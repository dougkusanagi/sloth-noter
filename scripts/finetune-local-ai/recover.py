"""Reconstrói somente o layout combinado do Qwen3.5-0.8B com referência compatível."""
import argparse
import struct
from pathlib import Path

import gguf
import numpy as np


def recover(base, trained, dest):
    ref, src = map(gguf.GGUFReader, (base, trained))
    if len(ref.tensors) != 320 or len(src.tensors) != 299:
        raise ValueError("Layout inesperado")
    for key in ("general.architecture", "tokenizer.ggml.tokens", "tokenizer.ggml.merges"):
        if ref.fields[key].contents() != src.fields[key].contents():
            raise ValueError(key)
    weights = {}
    for t in src.tensors:
        if t.name.startswith("blk.24."):
            continue  # camada auxiliar de previsão de múltiplos tokens
        for fused, left, right, cut in [
            ("ssm_beta_alpha", "ssm_beta", "ssm_alpha", 16),
            ("attn_qkv_gate", "attn_qkv", "attn_gate", 6144),
        ]:
            if t.name.endswith("." + fused + ".weight"):
                weights[t.name.replace(fused, left)] = (t, t.data[:cut])
                weights[t.name.replace(fused, right)] = (t, t.data[cut:])
                break
        else:
            weights[t.name] = (t, t.data)
    if weights.keys() != {t.name for t in ref.tensors}:
        raise ValueError("Tensores incompatíveis")
    header = bytearray(ref.data[:ref.tensors[0].field.offset])
    pos = 0
    for t in ref.tensors:
        source, data = weights[t.name]
        if tuple(source.shape[:-1]) != tuple(t.shape[:-1]) or data.shape[0] != t.data.shape[0]:
            raise ValueError(t.name)
        if t.name.endswith(("attn_qkv.weight", "attn_gate.weight", "ssm_beta.weight", "ssm_alpha.weight")):
            def sample(array, kind):
                rows = gguf.dequantize(array[::max(1, len(array)//32)], kind).astype(float).ravel()
                return rows / np.linalg.norm(rows)
            if not sample(data, source.tensor_type) @ sample(t.data, t.tensor_type) > 0.90:
                raise ValueError("Ordem divergente em " + t.name)
        name = t.name.encode()
        header.extend(struct.pack("<Q", len(name)) + name + struct.pack("<I", len(t.shape)))
        header.extend(t.shape.astype("<u8").tobytes() + struct.pack("<IQ", source.tensor_type, pos))
        pos += data.nbytes
        if pos % 32:
            raise ValueError("Alinhamento inesperado")
    with dest.open("xb") as out:
        out.write(header)
        out.write(bytes(-len(header) % 32))
        for t in ref.tensors:
            out.write(weights[t.name][1])
    print(dest, dest.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("base", "trained", "dest"):
        parser.add_argument(arg, type=Path)
    recover(**vars(parser.parse_args()))
