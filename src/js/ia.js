// Reconhecimento local: identifica estilo, temas, elementos e cor de uma imagem.
// Nada sai do aparelho. O modelo roda num Web Worker (ver ia-worker.js).
import dadosTexto from '../../modelo/vetores.json' with { type: 'json' };
import { ELEMENTOS } from './catalogo.js';
import { lerVetores, montarAnalise, decodificar, produto } from './ia-nucleo.js';

// Texto do worker, embutido pelo build (ferramentas/worker-ia.mjs).
const FONTE = typeof __IA_WORKER__ === 'string' ? __IA_WORKER__ : null;

const config = {
  modelo: './modelo/visao.onnx',
  wasm: './modelo/ort-wasm-simd-threaded.wasm',
  worker: FONTE,
};

// Erro com mensagem pronta para o usuário (a tela mostra o texto quando name é 'ErroApp').
const erroApp = (mensagem, opcoes, codigo = 'falha') => Object.assign(new Error(mensagem, opcoes), { name: 'ErroApp', codigo });

let carregando = null;
let motor = null;
let textos = null;

/**
 * Cada item pode ser um endereço, um ArrayBuffer ou uma função que devolve (promessa de)
 * ArrayBuffer, e que recebe avisar(feito, total). A função é a melhor opção no arquivo único: só decodifica quando precisa.
 */
export function configurar(novo) {
  for (const k of Object.keys(config)) if (novo && novo[k] != null) config[k] = novo[k];
}

export function disponivel() {
  return motor !== null;
}

/** Idempotente. Se falhar, uma nova chamada tenta outra vez. */
export function carregar(aoProgredir) {
  if (!carregando) {
    carregando = iniciar(aoProgredir).catch((e) => {
      carregando = null;
      throw e;
    });
  }
  return carregando;
}

async function iniciar(aoProgredir) {
  if (typeof WebAssembly === 'undefined') {
    throw erroApp('Este navegador não roda o reconhecimento de imagens. Marque o estilo manualmente ou abra o app em um navegador atualizado.');
  }
  const partes = [{ feito: 0, total: 0 }, { feito: 0, total: 0 }];
  const avisar = (i) => (feito, total) => {
    partes[i] = { feito, total };
    if (aoProgredir) {
      aoProgredir({ feito: partes[0].feito + partes[1].feito, total: partes[0].total + partes[1].total });
    }
  };
  let modelo, wasm;
  try {
    [modelo, wasm] = await Promise.all([obter(config.modelo, avisar(0)), obter(config.wasm, avisar(1))]);
  } catch (e) {
    throw erroApp('Não foi possível carregar o reconhecimento de imagens. Na primeira vez é preciso estar conectado; depois ele funciona sem internet. Enquanto isso, marque o estilo manualmente.', { cause: e }, 'sem-rede');
  }
  const novo = await criarMotor();
  try {
    await novo.pedir({ tipo: 'iniciar', modelo, wasm }, [modelo, wasm]);
  } catch (e) {
    novo.encerrar();
    throw erroApp('O reconhecimento de imagens não abriu neste aparelho, talvez por falta de memória. Feche outras abas e tente de novo, ou marque o estilo manualmente.', { cause: e });
  }
  prepararTextos();
  motor = novo;
}

function prepararTextos() {
  if (textos) return;
  textos = lerVetores(dadosTexto);
  textos.temasDe = new Map(ELEMENTOS.map((e) => [e.id, e.temas || []]));
}

async function obter(origem, avisar) {
  if (typeof origem === 'function') origem = await origem(avisar);
  if (ArrayBuffer.isView(origem)) {
    origem = origem.buffer.slice(origem.byteOffset, origem.byteOffset + origem.byteLength);
  } else if (origem instanceof ArrayBuffer) {
    origem = origem.slice(0); // a cópia vai para o worker; o original continua do chamador
  }
  if (origem instanceof ArrayBuffer) {
    avisar(origem.byteLength, origem.byteLength);
    return origem;
  }
  const resp = await fetch(origem);
  if (!resp.ok) throw new Error(`${origem}: ${resp.status}`);
  const total = Number(resp.headers.get('content-length')) || 0;
  if (!resp.body) return resp.arrayBuffer();
  const pedacos = [];
  let feito = 0;
  const leitor = resp.body.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    pedacos.push(value);
    feito += value.length;
    avisar(feito, Math.max(total, feito)); // com compressão, content-length pode ser menor
  }
  const tudo = new Uint8Array(feito);
  let o = 0;
  for (const p of pedacos) { tudo.set(p, o); o += p.length; }
  return tudo.buffer;
}

async function criarMotor() {
  if (!config.worker) throw new Error('App montado sem o módulo de reconhecimento (define __IA_WORKER__ no build).');
  const url = URL.createObjectURL(new Blob([config.worker], { type: 'text/javascript' }));
  try {
    return motorWorker(url);
  } catch {
    // Navegador que recusa Worker por blob: roda na própria página (a tela pode engasgar).
    await new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = ok;
      s.onerror = () => erro(new Error('módulo de reconhecimento bloqueado'));
      document.head.append(s);
    });
    return { pedir: (m) => globalThis.__meuFlashIA.atender(m), encerrar() {} };
  }
}

function motorWorker(url) {
  const w = new Worker(url);
  const espera = new Map();
  let n = 0, morto = null;
  w.onmessage = ({ data }) => {
    const p = espera.get(data.id);
    espera.delete(data.id);
    if (!p) return;
    if (data.ok) p.ok(data.r);
    else p.erro(new Error(data.erro));
  };
  const eu = {
    pedir(msg, transferir = []) {
      if (morto) return Promise.reject(morto);
      return new Promise((ok, erro) => {
        const id = ++n;
        espera.set(id, { ok, erro });
        w.postMessage({ ...msg, id }, transferir);
      });
    },
    encerrar() { w.terminate(); },
  };
  w.onerror = (e) => {
    morto = new Error('O reconhecimento parou: ' + (e.message || 'erro no worker'));
    for (const p of espera.values()) p.erro(morto);
    espera.clear();
    if (motor === eu) { motor = null; carregando = null; } // a próxima chamada recomeça
  };
  return eu;
}

/**
 * Analisa uma imagem. `exemplos` são as ideias já confirmadas pelo usuário:
 * [{ vetor, estilos, temas, elementos, cor }]
 */
export async function analisar(blob, { exemplos } = {}) {
  await carregar();
  let img;
  try {
    img = await decodificar(blob);
  } catch (e) {
    throw erroApp('Não foi possível ler esta imagem. Se for HEIC (iPhone), converta para JPG ou tire um print e adicione o print.', { cause: e });
  }
  const r = await motor.pedir({ tipo: 'analisar', ...img }, [img.pixels.buffer]);
  return montarAnalise(r, textos, exemplos);
}

/** Refaz a análise de uma imagem já processada (por exemplo, com exemplos novos), sem rodar o modelo. */
export function reavaliar(analise, { exemplos } = {}) {
  prepararTextos();
  return montarAnalise({ vetor: analise.vetor, cor: analise.corMedida || {} }, textos, exemplos);
}

/** As ideias mais parecidas com o vetor, da mais para a menos semelhante. */
export function semelhantes(vetor, ideias, n = 12) {
  if (!vetor) return [];
  const r = [];
  for (const ideia of ideias) {
    const v = ideia.ia && ideia.ia.vetor;
    if (v && v !== vetor && v.length === vetor.length) r.push({ ideia, s: produto(vetor, v) });
  }
  return r.sort((a, b) => b.s - a.s).slice(0, n);
}
