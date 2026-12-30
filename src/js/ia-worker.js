// Corre fora da tela: decodifica a imagem, prepara e roda o modelo.
// É empacotado à parte (ferramentas/worker-ia.mjs) e vira um texto dentro do app.
import * as ort from 'onnxruntime-web/wasm';
import { paraRgb, prepararVisoes, mediaVetores, analisarCor } from './ia-nucleo.js';

let sessao = null;

async function iniciar({ modelo, wasm }) {
  ort.env.wasm.numThreads = 1; // sem COOP/COEP não há memória compartilhada
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = wasm; // nada é buscado na rede
  ort.env.logLevel = 'error';
  sessao = await ort.InferenceSession.create(new Uint8Array(modelo), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
    enableMemPattern: true,
  });
}

async function analisar({ pixels, largura, altura }) {
  const t0 = performance.now();
  const rgb = paraRgb(pixels);
  const cor = analisarCor(rgb, largura, altura);
  const vetores = [];
  for (const t of prepararVisoes(rgb, largura, altura)) {
    const entrada = new ort.Tensor('float32', t, [1, 3, 224, 224]);
    const { vetor } = await sessao.run({ imagem: entrada });
    vetores.push(Float32Array.from(vetor.data));
    vetor.dispose();
  }
  return { vetor: mediaVetores(vetores), visoes: vetores, cor, ms: performance.now() - t0 };
}

export async function atender(pedido) {
  if (pedido.tipo === 'iniciar') return iniciar(pedido);
  if (pedido.tipo === 'analisar') return analisar(pedido);
  throw new Error('Pedido desconhecido: ' + pedido.tipo);
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  // Um pedido por vez, na ordem de chegada.
  let fila = Promise.resolve();
  globalThis.onmessage = ({ data }) => {
    fila = fila.then(async () => {
      try {
        globalThis.postMessage({ id: data.id, ok: true, r: await atender(data) });
      } catch (e) {
        globalThis.postMessage({ id: data.id, ok: false, erro: String((e && e.message) || e) });
      }
    });
  };
} else {
  // Sem Worker: o mesmo código roda na página, exposto por este nome.
  globalThis.__meuFlashIA = { atender };
}
