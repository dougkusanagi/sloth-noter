"""Compara GGUF no teste Rust já compilado. Não instala nem baixa modelos."""
import argparse
import json
import re
import subprocess
import tempfile
import os
import time
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from statistics import mean

import psutil

HERE = Path(__file__).resolve().parent


def scores(row, actual):
    ref = row["expected"]
    def protected(s):
        return sorted(re.findall(r"\[\[.*?\]\]|\[[ xX]\]|https?://[^\s)]+|#[\w-]+|(?:R\$\s*)?\d+(?:[.,:/-]\d+)*", s))
    result = dict(complete=bool(actual), exact=actual == ref, protected=bool(actual) and protected(actual) == protected(ref),
                  similarity=SequenceMatcher(None, ref, actual, autojunk=False).ratio())
    if row["action"] == "reorder-list":
        result["items"] = sorted(actual.splitlines()) == sorted(ref.splitlines())
    if row["action"] == "to-table":
        lines = actual.splitlines()
        result["table"] = len(lines) == len(ref.splitlines()) and bool(re.fullmatch(
            r"\s*\|(?:\s*:?-{3,}:?\s*\|){2,}\s*", lines[1]))
    if row["action"] == "summarize":
        result["bullets"] = 2 <= len(re.findall(r"^[-*] ", actual, re.M)) <= 4
    return result


def benchmark(binary, model, rows):
    with tempfile.TemporaryDirectory() as tmp:
        cases = Path(tmp) / "cases.jsonl"
        cases.write_text("".join(json.dumps(x) + "\n" for x in rows), encoding="utf8")
        with (Path(tmp) / "results").open("w+b") as log:
            with subprocess.Popen([binary, "local_ai::tests::evaluate_gguf", "--exact", "--ignored", "--nocapture"],
                    env=dict(os.environ, SLOTH_CASES=str(cases), SLOTH_GGUF=str(model)),
                    stdout=log, stderr=subprocess.STDOUT) as proc:
                process = psutil.Process(proc.pid)
                peak = 0
                while proc.poll() is None:
                    try:
                        peak = max(peak, process.memory_info().rss)
                    except psutil.NoSuchProcess:
                        break
                    time.sleep(.05)
                proc.wait()
            log.seek(0)
            text = log.read().decode("utf8", errors="replace")
    outputs = [json.loads(s) for s in re.findall(r"^RESULT (.+)$", text, re.M)]
    if proc.returncode or len(outputs) != len(rows):
        raise RuntimeError(text[-1800:])
    metrics = defaultdict(list)
    for row, output in zip(rows, outputs):
        output["scores"] = scores(row, output["output"])
        for metric, value in output["scores"].items():
            metrics[row["category"] + "." + metric].append(value)
    return dict(model=str(model), peak_rss_mib=peak/2**20,
                backend=re.findall(r".*offloaded .* layers to GPU.*", text),
                total_seconds=sum(x["seconds"] for x in outputs),
                means={k: mean(v) for k, v in metrics.items()}, outputs=outputs)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("models", type=Path, nargs="+")
    parser.add_argument("--quick", action="store_true")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    rows = [json.loads(line) for line in (HERE / "dataset.jsonl").read_text(encoding="utf8").splitlines()]
    rows = [row for row in rows if row["split"] == "test"]
    if args.quick:
        rows = [next(x for x in rows if x["category"] == k)
                for k in ("proofread", "summarize", "to-table", "reorder-list", "preserve")]
    report = dict(binary=str(args.binary), cases=rows, runs=[])
    for model in args.models:
        run = benchmark(args.binary.resolve(), model.resolve(strict=True), rows)
        report["runs"].append(run)
        print(model.name, round(run["total_seconds"], 2), "s", round(run["peak_rss_mib"]), "MiB", run["backend"])
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
