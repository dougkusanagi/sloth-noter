"""Empacota as fontes locais em um notebook autônomo."""
import json
from pathlib import Path
from textwrap import dedent

cells = []


def cell(source, kind="code"):
    item = dict(cell_type=kind, metadata={}, source=dedent(source).strip().splitlines(True),
                id=f"sloth-{len(cells)}")
    if kind == "code":
        item.update(outputs=[], execution_count=None)
    cells.append(item)


cell("""
# Sloth Note · Qwen3.5-0.8B
Use GPU L4 ou superior. Autorize o Drive para preservar os resultados. Os arquivos ficam em
`Meu Drive/Sloth-LoRA/r16`. São 1.600 notas de treino, 200 de validação e 200 reservadas.
Para comparar os dois tamanhos de adaptador, use RANKS = [16, 32]. Isso executa dois treinos.
O notebook seleciona pela perda de validação, sem consultar o teste.
Para repetir somente a exportação, mantenha a mesma pasta e os mesmos ranks.
""", "markdown")
cell("""
    from google.colab import drive
    from pathlib import Path
    import subprocess, sys, json, shutil
    drive.mount('/content/drive')
    root = Path('/content/drive/MyDrive/Sloth-LoRA')
    root.mkdir(parents=True, exist_ok=True)
    RANKS = [16]
    def run(*args):
        subprocess.run(list(map(str, args)), check=True)
    run(sys.executable, '-m', 'pip', 'install', '-q', 'transformers==5.5.4', 'peft==0.19.1', 'accelerate>=1.12,<2')
""")
for name in ["data.py", "train_qwen08b_lora.py"]:
    cell("%%writefile " + name + "\n" + Path(name).read_text(encoding="utf-8-sig"))
cell("""
    run(sys.executable, 'data.py')
    import hashlib
    fingerprint = hashlib.sha256(b''.join(Path(f).read_bytes() for f in
        ['data.py','dataset.jsonl','train_qwen08b_lora.py'])).hexdigest()
    def score(folder):
        return json.loads((folder/'metrics.json').read_text())['best_metric']
    for rank in RANKS:
        folder = root/f'r{rank}'
        folder.mkdir(exist_ok=True)
        marker = folder/'sources.sha256'
        if marker.exists() and marker.read_text() != fingerprint:
            raise RuntimeError('Fontes alteradas. Escolha uma pasta nova no Drive.')
        marker.write_text(fingerprint)
        if not (folder/'metrics.json').exists():
            run(sys.executable, 'train_qwen08b_lora.py', '--output', folder, '--rank', rank)
        print(rank, score(folder))
    best = min((root/f'r{rank}' for rank in RANKS), key=score)
    print('Adaptador escolhido:', best)
""")
cell("""
    if not (best/'merged.ok').exists():
        run(sys.executable, 'train_qwen08b_lora.py', '--output', best, '--merge')
        (best/'merged.ok').touch()
    print('Modelo mesclado salvo no Drive.')
""")
cell("""
    rev = 'd81235049384534c167caea52b85a694f6103d14'
    repo = Path('/content/llama-' + rev)
    if not (repo/'.git').exists():
        run('git','init',repo)
    run('git','-C',repo,'fetch','--depth=1','https://github.com/ggml-org/llama.cpp.git',rev)
    run('git','-C',repo,'checkout','--detach',rev)
    run(sys.executable,'-m','pip','install',repo/'gguf-py','sentencepiece','protobuf','mistral-common')
    build = repo/'build'
    run('cmake','-S',repo,'-B',build,'-DGGML_CUDA=OFF','-DLLAMA_CURL=OFF','-DLLAMA_BUILD_TESTS=OFF','-DCMAKE_BUILD_TYPE=Release')
    run('cmake','--build',build,'-j','3','--target','llama-quantize','llama-completion')
    fp = Path('/content/sloth-f16.gguf')
    result = Path('/content/Sloth-Qwen3.5-0.8B-Q4_K_M.gguf')
    run(sys.executable,repo/'convert_hf_to_gguf.py',best/'merged','--no-mtp','--outtype','f16','--outfile',fp)
    run(build/'bin/llama-quantize',fp,result,'Q4_K_M')
    run(build/'bin/llama-completion','-m',result,'-n','8','-p','Hoje é')
    shutil.copy2(result,best/result.name)
    (best/'llama-revision.txt').write_text(rev)
    from google.colab import files
    files.download(str(result))
""")
Path("sloth_note_qwen08b_lora.ipynb").write_text(json.dumps(dict(
    cells=cells, nbformat=4, nbformat_minor=5,
    metadata=dict(accelerator="GPU", kernelspec=dict(name="python3", display_name="Python 3"))),
    ensure_ascii=False, indent=1) + "\n", encoding="utf8")
