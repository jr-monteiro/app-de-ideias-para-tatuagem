#!/usr/bin/env python3
"""Gera modelo/visao.onnx (codificador de imagem) e modelo/vetores.json (vetores de texto).

O aplicativo não precisa deste script para funcionar: ele só é usado quando os
`prompts` de src/js/catalogo.js mudam (etapa "vetores") ou para refazer o modelo.

Preparo (uma vez, fora da pasta do projeto):
    python3 -m venv /tmp/ia && . /tmp/ia/bin/activate
    pip install torch torchvision open_clip_torch onnx onnxruntime onnxscript
    curl -L -o /tmp/tinyclip.pt https://github.com/wkcn/TinyCLIP-model-zoo/releases/download/checkpoints/TinyCLIP-ViT-40M-32-Text-19M-LAION400M.pt

Uso:
    python ferramentas/exportar_modelo.py /tmp/tinyclip.pt              # tudo
    python ferramentas/exportar_modelo.py /tmp/tinyclip.pt --so vetores # só os textos (rápido)

Requer `node` no PATH, para ler src/js/catalogo.js.
Pesos e arquitetura: TinyCLIP (Microsoft), licença MIT.
https://github.com/microsoft/Cream/tree/main/TinyCLIP
"""
import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import torch
from open_clip import get_tokenizer
from open_clip.model import CLIP

RAIZ = Path(__file__).resolve().parent.parent
SHA_PESOS = "af5042c3e3662c43573c16113d4a72014cf3aa19267a7a50c4b94be3c4e8366a"

# Textos de referência para calibrar: o app compara a imagem também com eles.
NEUTROS = {
    "nao-tatuagem": [
        "a photo of an everyday object", "a photo of a landscape", "a screenshot of a phone app",
        "a photo of a document with text", "a photo of food on a plate", "a photo of a street with cars",
        "a photo of a room", "a photo of people at a party", "a photo of an animal in nature",
    ],
    "pele-sem-tatuagem": [
        "a photo of bare skin without any tattoo", "a photo of a bare arm with no tattoo",
        "a photo of a naked back without tattoos", "a close-up photo of clean skin",
    ],
    "tatuagem": [
        "a photo of a tattoo", "a photo of a tattoo on skin", "a tattoo design", "a tattoo flash sheet",
        "a tattoo stencil drawing on white paper", "a close-up photo of a tattoo on an arm",
    ],
}


def carregar_modelo(caminho):
    resumo = hashlib.sha256(Path(caminho).read_bytes()).hexdigest()
    if resumo != SHA_PESOS:
        raise SystemExit(f"Pesos diferentes dos esperados (sha256 {resumo}).")
    # weights_only=True: não executa código embutido no arquivo.
    pesos = torch.load(caminho, map_location="cpu", weights_only=True)["state_dict"]
    pesos = {k.removeprefix("module."): v.float() for k, v in pesos.items()}
    modelo = CLIP(
        512,
        dict(image_size=224, layers=12, width=512, patch_size=32),
        dict(context_length=77, vocab_size=49408, width=512, heads=8, layers=6),
        quick_gelu=False,
    )
    r = modelo.load_state_dict(pesos, strict=False)
    assert not r.unexpected_keys and all("attn_mask" in k for k in r.missing_keys), r
    return modelo.eval()


class Visao(torch.nn.Module):
    """Codificador de imagem com a normalização L2 já na saída."""

    def __init__(self, modelo):
        super().__init__()
        self.visual = modelo.visual

    def forward(self, imagem):
        v = self.visual(imagem)
        return v / v.norm(dim=-1, keepdim=True)


def exportar_visao(modelo, destino, fp32=None):
    import onnx
    from onnx import TensorProto, helper, numpy_helper
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.shape_inference import quant_pre_process

    with tempfile.TemporaryDirectory() as tmp:
        bruto = fp32 or f"{tmp}/fp32.onnx"
        torch.backends.mha.set_fastpath_enabled(False)
        torch.onnx.export(
            Visao(modelo), torch.randn(2, 3, 224, 224), bruto,
            input_names=["imagem"], output_names=["vetor"],
            dynamic_axes={"imagem": {0: "n"}, "vetor": {0: "n"}},
            opset_version=17, dynamo=False,
        )
        pre = f"{tmp}/pre.onnx"
        quant_pre_process(bruto, pre, skip_symbolic_shape=True)
        # Só as camadas lineares viram int8 (por canal). A convolução que recorta a
        # imagem em blocos fica de fora: quantizada, ela degrada e quase não economiza.
        quantize_dynamic(
            pre, destino, op_types_to_quantize=["MatMul", "Gemm"], per_channel=True,
            weight_type=QuantType.QInt8, extra_options={"MatMulConstBOnly": True},
        )
    # Os pesos que restaram em fp32 são guardados em fp16 e convertidos na carga.
    m = onnx.load(destino)
    novos = []
    for ini in list(m.graph.initializer):
        if ini.data_type != TensorProto.FLOAT:
            continue
        a = numpy_helper.to_array(ini)
        if a.size < 4096:
            continue
        nome = ini.name
        m.graph.initializer.remove(ini)
        m.graph.initializer.append(numpy_helper.from_array(a.astype(np.float16), nome + "_f16"))
        novos.append(helper.make_node("Cast", [nome + "_f16"], [nome], to=TensorProto.FLOAT))
    for n in reversed(novos):
        m.graph.node.insert(0, n)
    onnx.checker.check_model(m)
    onnx.save(m, destino)
    print(f"{destino}: {Path(destino).stat().st_size / 1e6:.1f} MB")


def ler_catalogo():
    js = (
        "const c = await import(process.argv[1]);"
        "const f = l => l.map(x => ({id: x.id, prompts: x.prompts}));"
        "console.log(JSON.stringify({estilos: f(c.ESTILOS), temas: f(c.TEMAS),"
        " elementos: f(c.ELEMENTOS), cores: f(c.CORES)}));"
    )
    uri = (RAIZ / "src/js/catalogo.js").as_uri()
    r = subprocess.run(
        ["node", "--input-type=module", "-e", js, uri],
        check=True, capture_output=True, text=True,
    )
    return json.loads(r.stdout)


@torch.no_grad()
def vetor_medio(modelo, tok, prompts):
    v = modelo.encode_text(tok(prompts), normalize=True).mean(0)
    return (v / v.norm()).numpy()


def exportar_vetores(modelo, destino):
    tok = get_tokenizer("ViT-B-32")  # mesmo vocabulário BPE do CLIP
    grupos = ler_catalogo()
    grupos["neutros"] = [{"id": k, "prompts": v} for k, v in NEUTROS.items()]
    saida = {
        "modelo": "TinyCLIP-ViT-40M-32-Text-19M-LAION400M",
        "dim": 512,
        "escala": round(float(modelo.logit_scale.exp()), 3),
        "grupos": {},
    }
    for nome, itens in grupos.items():
        sem = [i["id"] for i in itens if not i.get("prompts")]
        if sem:
            raise SystemExit(f"Sem prompts em {nome}: {sem}")
        v = np.stack([vetor_medio(modelo, tok, i["prompts"]) for i in itens])
        # int8 por vetor; quem lê normaliza de novo, então a escala não é guardada.
        q = np.round(v / np.abs(v).max(1, keepdims=True) * 127).astype(np.int8)
        saida["grupos"][nome] = {
            "ids": [i["id"] for i in itens],
            "v": base64.b64encode(q.tobytes()).decode(),
        }
        print(f"{nome}: {len(itens)} vetores")
    Path(destino).write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
    print(f"{destino}: {Path(destino).stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Exporta o modelo e os vetores de texto.")
    p.add_argument("pesos")
    p.add_argument("--so", choices=["visao", "vetores"])
    p.add_argument("--fp32", help="guarda também o ONNX fp32 neste caminho (para comparar)")
    a = p.parse_args()
    m = carregar_modelo(a.pesos)
    (RAIZ / "modelo").mkdir(exist_ok=True)
    if a.so != "vetores":
        exportar_visao(m, str(RAIZ / "modelo/visao.onnx"), a.fp32)
    if a.so != "visao":
        exportar_vetores(m, RAIZ / "modelo/vetores.json")
