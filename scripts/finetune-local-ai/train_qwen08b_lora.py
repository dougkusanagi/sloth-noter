"""Treino de texto em GPU. O adaptador fica salvo antes da mesclagem."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from data import PROMPTS, SYSTEM


def encode(row, tokenizer):
    instruction = PROMPTS[row["criterion"] or row["action"]]
    prompt = (f"<|im_start|>system\n{SYSTEM}<|im_end|>\n"
              f"<|im_start|>user\n{instruction}\n\n{row['input']}<|im_end|>\n"
              "<|im_start|>assistant\n")
    prefix = tokenizer.encode(prompt, add_special_tokens=False)
    answer = tokenizer.encode(row["expected"] + "<|im_end|>", add_special_tokens=False)
    if len(prefix) + len(answer) > 4096:
        raise ValueError("Exemplo longo demais. Divida a nota antes de treinar.")
    return {"input_ids": prefix + answer, "labels": [-100]*len(prefix) + answer,
            "attention_mask": [1]*(len(prefix) + len(answer))}


def main():
    import torch
    from peft import LoraConfig, PeftModel, get_peft_model
    from transformers import (AutoTokenizer, DataCollatorForSeq2Seq, EarlyStoppingCallback,
                              Qwen3_5ForCausalLM, Trainer, TrainingArguments, set_seed)

    parser = argparse.ArgumentParser()
    parser.add_argument("--rank", type=int, choices=[16, 32], default=16)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--merge", action="store_true")
    opts = parser.parse_args()
    out = opts.output
    adapter = out / "adapter"
    set_seed(42)
    if not torch.cuda.is_available():
        raise RuntimeError("Selecione uma GPU no Colab.")
    bf16 = torch.cuda.is_bf16_supported()
    name = "Qwen/Qwen3.5-0.8B"
    revision = (out / "revision.txt").read_text().strip() if opts.merge else "main"
    model = Qwen3_5ForCausalLM.from_pretrained(name, revision=revision,
        dtype=torch.bfloat16 if bf16 else torch.float16, device_map={"": 0})
    if opts.merge:
        merged = PeftModel.from_pretrained(model, adapter).merge_and_unload(safe_merge=True)
        merged.save_pretrained(out / "merged")
        AutoTokenizer.from_pretrained(adapter).save_pretrained(out / "merged")
        return
    revision = model.config._commit_hash
    if not revision:
        raise RuntimeError("Revisão do modelo indisponível")
    tokenizer = AutoTokenizer.from_pretrained(name, revision=revision)
    out.mkdir(parents=True, exist_ok=True)
    if adapter.exists():
        raise FileExistsError("Escolha outra pasta para preservar o adaptador anterior.")
    (out / "revision.txt").write_text(revision)
    (out / "requirements.txt").write_bytes(subprocess.check_output([sys.executable, "-m", "pip", "freeze"]))
    data = {"train": [], "validation": []}
    for line in Path("dataset.jsonl").read_text(encoding="utf8").splitlines():
        row = json.loads(line)
        if row["split"] in data:
            data[row["split"]].append(encode(row, tokenizer))
    assert [len(x) for x in data.values()] == [1600, 200]
    model = get_peft_model(model, LoraConfig(
        r=opts.rank, lora_alpha=opts.rank*2, lora_dropout=0.05, task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj",
                        "down_proj", "in_proj_qkv", "in_proj_z", "out_proj"]))
    model.print_trainable_parameters()
    trainer = Trainer(model=model, train_dataset=data["train"], eval_dataset=data["validation"],
        data_collator=DataCollatorForSeq2Seq(tokenizer, pad_to_multiple_of=8),
        callbacks=[EarlyStoppingCallback(early_stopping_patience=2)],
        args=TrainingArguments(output_dir=str(out / "checkpoints"), learning_rate=1e-4,
            per_device_train_batch_size=4, gradient_accumulation_steps=4, per_device_eval_batch_size=4,
            bf16=bf16, fp16=not bf16, num_train_epochs=3, warmup_steps=15,
            eval_strategy="steps", eval_steps=50, save_steps=50, save_total_limit=2,
            load_best_model_at_end=True, metric_for_best_model="eval_loss", greater_is_better=False,
            logging_steps=10, report_to="none", seed=42))
    trainer.train()
    trainer.save_model(str(adapter))
    tokenizer.save_pretrained(adapter)
    trainer.state.save_to_json(str(out / "metrics.json"))
    print("Melhor perda de validação:", trainer.state.best_metric)


if __name__ == "__main__":
    main()
