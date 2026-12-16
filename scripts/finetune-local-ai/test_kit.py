import ast
import json
import unittest
from collections import Counter
from pathlib import Path

from data import generate, SYSTEM, PROMPTS
from train_qwen08b_lora import encode


class Kit(unittest.TestCase):
    def test_dataset(self):
        rows = list(generate())
        self.assertEqual(rows, [json.loads(x) for x in Path("dataset.jsonl").read_text(encoding="utf8").splitlines()])
        self.assertEqual(Counter(r["split"] for r in rows), {"train":1600, "validation":200, "test":200})
        self.assertEqual(len({r["input"] for r in rows}), 2000)
        rust = Path("../../src-tauri/src/local_ai.rs").read_text(encoding="utf8")
        for prompt in [SYSTEM, *PROMPTS.values()]:
            self.assertIn(prompt, rust)
        for row in rows:
            if row["action"] == "reorder-list":
                self.assertCountEqual(row["input"].splitlines(), row["expected"].splitlines())
            if row["category"] == "preserve":
                self.assertEqual(row["input"], row["expected"])
            self.assertNotIn(row["input"].replace("\n", "\\n"), rust)

    def test_mask(self):
        class Tokenizer:
            def encode(self, text, **kwargs):
                return list(text.encode())
        row = next(generate())
        example = encode(row, Tokenizer())
        labels = example["labels"]
        self.assertEqual(bytes(x for x in labels if x != -100).decode(), row["expected"] + "<|im_end|>")
        self.assertEqual(len(labels), len(example["input_ids"]))
        self.assertEqual(labels[0], -100)

    def test_notebook(self):
        notebook = json.loads(Path("sloth_note_qwen08b_lora.ipynb").read_text(encoding="utf8"))
        for cell in notebook["cells"]:
            if cell["cell_type"] == "code":
                source = "".join(cell["source"])
                if source.startswith("%%writefile"):
                    magic, source = source.split("\n", 1)
                    self.assertEqual(source, Path(magic.split()[1]).read_text(encoding="utf8").strip())
                ast.parse(source)
