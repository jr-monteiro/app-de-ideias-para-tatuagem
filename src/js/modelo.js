// Arquivos pesados do reconhecimento na PWA: baixados uma vez, em fatias, e retomados de onde pararam.
// Ficam no mesmo depósito que o service worker serve, então depois disso funcionam sem rede.
const CACHE = 'mf-arquivos';
const PARCIAL = 'mf-parcial';
const FATIA = 2 * 1024 * 1024;
const PRAZO = 180000;

/** { 'modelo/visao.onnx': { hash, tamanho }, ... }, definido pelo build. */
const PESADOS = typeof __PESADOS__ === 'undefined' ? {} : __PESADOS__;
const nomes = Object.keys(PESADOS);
const base = () => new URL('./', location.href).href;
const chaveDe = (nome) => `${base()}${nome}?h=${PESADOS[nome].hash}`;

export const temPesados = () => nomes.length > 0 && !!globalThis.caches && !!globalThis.crypto?.subtle;

/** feito e total em bytes, somando os arquivos; pronto: tudo guardado neste aparelho. */
export const pesados = { feito: 0, total: nomes.reduce((s, n) => s + PESADOS[n].tamanho, 0), pronto: false, erro: false, adiado: false };
const feitoDe = {};
const ouvintes = new Set();
export function ouvirPesados(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function anunciar(nome, feito) {
  feitoDe[nome] = feito;
  pesados.feito = Object.values(feitoDe).reduce((s, x) => s + x, 0);
  for (const fn of [...ouvintes]) fn(pesados);
}

async function confere(bytes, nome) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
  return bytes.byteLength === PESADOS[nome].tamanho && hex.startsWith(PESADOS[nome].hash);
}

async function baixar(nome, avisar) {
  const { tamanho } = PESADOS[nome];
  const chave = chaveDe(nome);
  const c = await caches.open(CACHE);
  const guardado = await c.match(chave);
  if (guardado) { avisar(tamanho); return guardado.arrayBuffer(); }

  const p = await caches.open(PARCIAL);
  const tudo = new Uint8Array(tamanho);
  let feito = 0;
  for (let i = 0; feito < tamanho; i += 1) {
    const parte = `${chave}&parte=${i}`;
    let fatia = await p.match(parte).then((r) => r?.arrayBuffer());
    if (!fatia) {
      const fim = Math.min(feito + FATIA, tamanho) - 1;
      const r = await fetch(`${base()}${nome}`, { headers: { range: `bytes=${feito}-${fim}` }, cache: 'no-store', signal: AbortSignal.timeout(PRAZO) });
      if (!r.ok) throw new Error(`${nome}: ${r.status}`);
      fatia = await r.arrayBuffer();
      if (r.status !== 206) { // servidor sem retomada: veio inteiro
        if (fatia.byteLength !== tamanho) throw new Error(`${nome}: tamanho inesperado`);
        tudo.set(new Uint8Array(fatia));
        feito = tamanho;
        break;
      }
      if (fatia.byteLength !== fim - feito + 1) throw new Error(`${nome}: fatia incompleta`);
      await p.put(parte, new Response(fatia)).catch(() => {}); // sem espaço: segue só na memória
    }
    tudo.set(new Uint8Array(fatia), feito);
    feito += fatia.byteLength;
    avisar(feito);
  }
  const certo = await confere(tudo, nome);
  if (certo) await c.put(chave, new Response(tudo, { headers: { 'content-type': nome.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'content-length': String(tamanho) } })).catch(() => {});
  for (const k of await p.keys()) if (k.url.startsWith(`${base()}${nome}?`)) await p.delete(k);
  if (!certo) throw new Error(`${nome}: conteúdo não confere`); // o app no servidor mudou no meio: a próxima tentativa começa limpa
  return tudo.buffer;
}

const emCurso = new Map();
/** ArrayBuffer do arquivo. Pedidos simultâneos dividem o mesmo download. */
export function obterPesado(nome, aoProgredir) {
  if (!emCurso.has(nome)) {
    emCurso.set(nome, baixar(nome, (n) => anunciar(nome, n)).finally(() => emCurso.delete(nome)));
  }
  const total = PESADOS[nome].tamanho;
  aoProgredir?.(feitoDe[nome] || 0, total);
  const parar = ouvirPesados(() => aoProgredir?.(feitoDe[nome] || 0, total));
  // Cópia: quem recebe transfere o buffer ao worker, e o outro pedido ficaria sem nada.
  return emCurso.get(nome).then((b) => { conferirPronto().catch(() => {}); return b.slice(0); }).finally(parar);
}

const guardadoAqui = async (nome) => !!(await (await caches.open(CACHE)).match(chaveDe(nome)));
async function conferirPronto() {
  for (const n of nomes) if (await guardadoAqui(n)) feitoDe[n] = PESADOS[n].tamanho;
  pesados.pronto = nomes.every((n) => feitoDe[n] === PESADOS[n].tamanho) && (await Promise.all(nomes.map(guardadoAqui))).every(Boolean);
  if (pesados.pronto) pesados.erro = false;
  anunciar(nomes[0], feitoDe[nomes[0]] || 0);
  return pesados.pronto;
}

let garantindo = null;
/** Baixa o que falta para o reconhecimento funcionar sem rede. Devolve true quando está tudo guardado. */
export function garantirPesados() {
  garantindo ||= (async () => {
    try {
      pesados.erro = false;
      if (!(await conferirPronto())) {
        for (const n of nomes) if (!(await guardadoAqui(n))) await obterPesado(n);
        await conferirPronto();
      }
    } catch (e) {
      console.warn('Download do reconhecimento interrompido', e);
      pesados.erro = true;
    } finally { garantindo = null; }
    for (const fn of [...ouvintes]) fn(pesados);
    return pesados.pronto;
  })();
  return garantindo;
}

/** Mantém tentando: ao abrir, quando a rede volta e quando o app volta à frente. */
export function manterPesados() {
  const tentar = () => {
    if (pesados.pronto || document.visibilityState === 'hidden') return;
    pesados.adiado = !!navigator.connection?.saveData; // economia de dados ligada: só baixa quando houver o que reconhecer
    if (pesados.adiado) conferirPronto().catch(() => {}); else garantirPesados();
  };
  addEventListener('online', tentar);
  document.addEventListener('visibilitychange', tentar);
  setTimeout(tentar, 1500); // depois que a primeira tela assentou
}
