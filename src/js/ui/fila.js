// Fila de reconhecimento em segundo plano: uma imagem por vez, retomada ao reabrir o app.
import * as db from '../db.js';
import * as ia from '../ia.js';
import { estado, ouvir, mudar, ideia } from './estado.js';
import { porAnalisar, aplicarAnalise, exemplosDe, emDuvida, limparSugestoes } from './analise.js';

// fase: parada | preparando | analisando | indisponivel
export const fila = { fase: 'parada', feitas: 0, total: 0, preparo: 0, erro: null };
const ouvintes = new Set();
const falhas = new Set();
let rodando = false;
let suspensa = false;
let resultado = { alta: 0, duvida: 0 };

export function ouvirFila(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function anunciar(mudanca) {
  Object.assign(fila, mudanca);
  for (const fn of [...ouvintes]) fn(fila);
}

const pendentes = () => estado.ideias.filter((i) => porAnalisar(i) && !falhas.has(i.id)).sort((a, b) => a.criadaEm - b.criadaEm);
const respiro = () => new Promise((ok) => (globalThis.requestIdleCallback ? requestIdleCallback(ok, { timeout: 400 }) : setTimeout(ok, 30)));

// Faltou rede para baixar o modelo: tenta sozinho quando ela volta ou quando o app volta à frente.
function retomarSemRede() {
  if (fila.fase === 'indisponivel' && fila.erro?.codigo === 'sem-rede' && document.visibilityState !== 'hidden') tentarDeNovo();
}

let aoTerminar = () => {};
export function iniciarFila(fnTerminar) {
  aoTerminar = fnTerminar || aoTerminar;
  ouvir(() => { if (!rodando && !suspensa && fila.fase !== 'indisponivel' && pendentes().length) rodar(); });
  addEventListener('online', retomarSemRede);
  document.addEventListener('visibilitychange', retomarSemRede);
  if (pendentes().length) rodar();
}

export function tentarDeNovo() {
  falhas.clear();
  anunciar({ fase: 'parada', erro: null });
  rodar();
}

/** Segura a fila durante importação ou limpeza. */
export function suspender(v) {
  suspensa = v;
  if (!v && fila.fase !== 'indisponivel') rodar();
}

async function preparar() {
  if (ia.disponivel()) return true;
  anunciar({ fase: 'preparando', preparo: 0 });
  try {
    await ia.carregar((p) => anunciar({ preparo: p?.total ? Math.min(1, p.feito / p.total) : 0 }));
    return true;
  } catch (e) {
    console.warn('Reconhecimento indisponível', e);
    anunciar({ fase: 'indisponivel', erro: e });
    return false;
  }
}

async function rodar() {
  if (rodando || suspensa) return;
  let lista = pendentes();
  if (!lista.length) return;
  rodando = true;
  resultado = { alta: 0, duvida: 0 };
  let feitas = 0;
  try {
    if (!(await preparar())) return;
    while (!suspensa && (lista = pendentes()).length) {
      const i = lista[0];
      anunciar({ fase: 'analisando', feitas, total: feitas + lista.length });
      await respiro();
      try {
        const capa = i.imagemIds[0];
        const im = await db.imagens.obter(capa);
        if (!im) throw new Error('imagem ausente');
        const a = await ia.analisar(im.blob, { exemplos: exemplosDe(estado.ideias) });
        let mudou = false;
        await mudar(i.id, (o) => {
          if (o.imagemIds[0] !== capa) return;
          mudou = o.ia.estado !== 'confirmada';
          aplicarAnalise(o, a);
        }, { manterDatas: true });
        const depois = ideia(i.id);
        if (depois?.imagemIds[0] === capa && porAnalisar(depois)) falhas.add(i.id);
        if (mudou) resultado[a.confianca === 'alta' ? 'alta' : 'duvida'] += 1;
      } catch (e) {
        console.warn('Análise falhou', e);
        falhas.add(i.id);
      }
      feitas += 1;
    }
  } finally {
    rodando = false;
    if (fila.fase !== 'indisponivel') {
      anunciar({ fase: 'parada', feitas: 0, total: 0 });
      if (feitas && !suspensa) aoTerminar(resultado);
    }
  }
}

/** Reaproveita o que o usuário acabou de ensinar nas dúvidas que restam, sem rodar o modelo de novo. */
export async function reaprender() {
  if (!ia.reavaliar) return 0;
  const exemplos = exemplosDe(estado.ideias);
  if (!exemplos.length) return 0;
  let resolvidas = 0;
  for (const i of estado.ideias.filter((x) => emDuvida(x) && x.ia.vetor && x.ia.sugestoes.corMedida)) {
    try {
      const a = ia.reavaliar({ ...i.ia.sugestoes, vetor: i.ia.vetor }, { exemplos });
      if (a.confianca !== 'alta') continue;
      await mudar(i.id, (o) => {
        if (!emDuvida(o)) return;
        limparSugestoes(o);
        aplicarAnalise(o, { ...a, vetor: o.ia.vetor, pTatuagem: o.ia.sugestoes.pTatuagem });
      }, { manterDatas: true });
      resolvidas += 1;
    } catch (e) { console.warn(e); }
  }
  return resolvidas;
}
