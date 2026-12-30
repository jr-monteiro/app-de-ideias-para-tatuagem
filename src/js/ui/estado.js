// Cópia em memória do acervo: a grade e a busca leem daqui; o banco avisa o que mudou.
import * as db from '../db.js';

export const estado = { ideias: [], colecoes: [], pronto: false };
const porId = new Map();
const minis = new Map(); // id -> { url, largura, altura }
const ouvintes = new Set();
let agendado = false;

function anunciar() {
  if (agendado) return;
  agendado = true;
  queueMicrotask(() => {
    agendado = false;
    estado.ideias = [...porId.values()];
    for (const fn of [...ouvintes]) {
      try { fn(); } catch (e) { console.error(e); }
    }
  });
}

/** fn() a cada mudança do acervo; devolve o cancelamento. */
export function ouvir(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

function guardarMini(im) {
  soltarMini(im.id);
  minis.set(im.id, { url: URL.createObjectURL(im.mini || im.blob), largura: im.largura || 1, altura: im.altura || 1 });
}
function soltarMini(id) {
  const m = minis.get(id);
  if (m) { URL.revokeObjectURL(m.url); minis.delete(id); }
}

async function carregarTudo() {
  const [is, ims, cs] = await Promise.all([db.ideias.listar(), db.imagens.listar(), db.colecoes.listar()]);
  porId.clear();
  for (const i of is) porId.set(i.id, i);
  for (const id of [...minis.keys()]) soltarMini(id);
  for (const im of ims) guardarMini(im);
  estado.colecoes = ordenarColecoes(cs);
  estado.ideias = [...porId.values()];
}

const ordenarColecoes = (cs) => cs.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));

export async function iniciarEstado() {
  await db.verificarBanco();
  db.aoMudar(async ({ loja, id }) => {
    try {
      if (loja === 'ideias' || loja === 'imagens') {
        if (id == null) await carregarTudo();
        else if (loja === 'ideias') {
          const i = await db.ideias.obter(id);
          if (i) porId.set(id, i); else porId.delete(id);
        } else {
          const im = await db.imagens.obter(id);
          if (im) guardarMini(im); else soltarMini(id);
        }
      } else if (loja === 'colecoes') estado.colecoes = ordenarColecoes(await db.colecoes.listar());
      else return;
      anunciar();
    } catch (e) { console.error(e); }
  });
  await carregarTudo();
  estado.pronto = true;
}

export const ideia = (id) => porId.get(id) || null;
export const mini = (id) => minis.get(id) || null;
export const colecao = (id) => estado.colecoes.find((c) => c.id === id) || null;

/** Altera uma ideia já refletindo na memória, para a tela responder na hora. */
export async function mudar(id, fn, opcoes) {
  const nova = await db.mudarIdeia(id, fn, opcoes);
  if (nova) { porId.set(id, nova); anunciar(); }
  return nova;
}
export async function incluir(obj) {
  const nova = await db.ideias.salvar(obj);
  porId.set(nova.id, nova);
  anunciar();
  return nova;
}

/** Protege as imagens da faxina enquanto ainda dá para desfazer. Devolve soltar(). */
export function reterImagens() {
  let cedo = false;
  let soltar;
  const fim = db.segurarImagens(() => new Promise((ok) => { soltar = ok; if (cedo) ok(); }));
  return () => { cedo = true; soltar?.(); return fim; };
}

/** Apaga a ideia; as imagens só saem quando limpar() é chamado, para dar tempo de desfazer. */
export async function apagarIdeia(id) {
  const antiga = porId.get(id);
  if (!antiga) return null;
  const soltar = reterImagens();
  try {
    await db.ideias.apagar(id);
  } catch (e) { soltar(); throw e; }
  porId.delete(id);
  anunciar();
  return {
    async desfazer() { try { await db.ideias.salvar(antiga, { manterDatas: true }); } finally { soltar(); } },
    async limpar() { await soltar(); await db.limparImagensSoltas(antiga.imagemIds); },
  };
}
