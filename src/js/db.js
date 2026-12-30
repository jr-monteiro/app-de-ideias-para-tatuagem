// Banco local do Meu Flash (IndexedDB). Nada aqui fala com a rede.

const NOME = 'meu-flash';
const VERSAO = 1;
const LOJAS = ['ideias', 'imagens', 'colecoes', 'fotosCorpo', 'simulacoes'];
const LADO_MAXIMO = 1600;
const LADO_MINI = 480;

/** Erro com texto pronto para a tela. `codigo`: sem-banco, sem-espaco, imagem-ilegivel, invalido, falha. */
export class ErroApp extends Error {
  constructor(codigo, mensagem, causa) {
    super(mensagem, causa ? { cause: causa } : undefined);
    this.name = 'ErroApp';
    this.codigo = codigo;
  }
}

export function novoId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = c?.getRandomValues
    ? c.getRandomValues(new Uint8Array(16))
    : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------- conexão

let conexao = null;

function traduzirErro(e) {
  if (e instanceof ErroApp) return e;
  if (e?.name === 'QuotaExceededError') {
    return new ErroApp('sem-espaco', 'O aparelho está sem espaço para guardar isto. Libere espaço ou apague ideias antigas e tente de novo.', e);
  }
  if (e?.name === 'VersionError') {
    return new ErroApp('sem-banco', 'Suas ideias já foram abertas por uma versão mais nova do Meu Flash e continuam guardadas. Feche todas as abas do app e abra de novo, com internet, para receber a versão atual.', e);
  }
  if (['InvalidStateError', 'SecurityError', 'UnknownError'].includes(e?.name)) {
    return new ErroApp('sem-banco', 'O navegador não deixou abrir o armazenamento deste app. Saia da navegação anônima, feche outras abas do Meu Flash e abra de novo.', e);
  }
  return new ErroApp('falha', 'Não consegui gravar no aparelho. Tente de novo.', e);
}

function abrir() {
  if (conexao) return conexao;
  conexao = new Promise((ok, falha) => {
    if (!globalThis.indexedDB) {
      falha(new ErroApp('sem-banco', 'Este navegador não oferece armazenamento local. Abra o Meu Flash no Chrome, Edge, Firefox ou Safari atualizado, fora da navegação anônima.'));
      return;
    }
    let pedido;
    try {
      pedido = indexedDB.open(NOME, VERSAO);
    } catch (e) {
      falha(traduzirErro(e));
      return;
    }
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      for (const loja of LOJAS) {
        if (!db.objectStoreNames.contains(loja)) db.createObjectStore(loja, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes', { keyPath: 'chave' });
    };
    pedido.onblocked = () => falha(new ErroApp('sem-banco', 'Há outra aba do Meu Flash aberta com uma versão antiga. Feche as outras abas e abra de novo.'));
    pedido.onerror = () => falha(traduzirErro(pedido.error));
    pedido.onsuccess = () => {
      const db = pedido.result;
      db.onversionchange = () => { db.close(); conexao = null; };
      db.onclose = () => { conexao = null; };
      ok(db);
    };
  });
  conexao.catch(() => { conexao = null; });
  return conexao;
}

async function transacao(lojas, modo, fn) {
  let db = await abrir();
  let tx;
  try {
    tx = db.transaction(lojas, modo);
  } catch (e) {
    // O sistema pode fechar a conexão com o app em segundo plano (comum no iOS): reabre uma vez.
    if (e?.name !== 'InvalidStateError') throw traduzirErro(e);
    conexao = null;
    db = await abrir();
    tx = db.transaction(lojas, modo);
  }
  return new Promise((ok, falha) => {
    let pedido;
    tx.oncomplete = () => ok(pedido?.result);
    tx.onabort = () => falha(traduzirErro(tx.error));
    tx.onerror = () => {};
    try {
      pedido = fn(tx);
    } catch (e) {
      try { tx.abort(); } catch { /* já encerrada */ }
      falha(traduzirErro(e));
    }
  });
}

/** Confirma que o banco abre; lança ErroApp com a orientação quando não abre. */
export async function verificarBanco() {
  await abrir();
}

// ---------------------------------------------------------------- avisos de mudança

const ouvintes = new Set();
let canal = null;
try {
  canal = new BroadcastChannel('meu-flash');
  canal.unref?.();
  canal.onmessage = (e) => {
    if (e.data && typeof e.data.loja === 'string') emitir({ loja: e.data.loja, id: e.data.id, deOutraAba: true });
  };
} catch { /* sem canal: só esta aba é avisada */ }

function emitir(ev) {
  for (const fn of [...ouvintes]) {
    try { fn(ev); } catch (e) { console.error(e); }
  }
}

function avisar(loja, id) {
  emitir({ loja, id });
  try { canal?.postMessage({ loja, id }); } catch { /* aba fechando */ }
}

/** Chama fn({loja, id}) a cada gravação ou exclusão. Devolve a função que cancela. id null = loja inteira mudou. */
export function aoMudar(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

// ---------------------------------------------------------------- lojas

const texto = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const lista = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : []);

/** Ideia completa a partir de um objeto parcial. */
export function novaIdeia(o = {}) {
  const imagemIds = lista(o.imagemIds);
  const ia = o.ia || {};
  return {
    ...o,
    titulo: texto(o.titulo),
    notas: texto(o.notas),
    link: texto(o.link),
    tatuador: texto(o.tatuador),
    imagemIds,
    estilos: lista(o.estilos),
    temas: lista(o.temas),
    elementos: lista(o.elementos),
    cor: o.cor || null,
    partes: lista(o.partes),
    tamanho: o.tamanho || null,
    situacao: o.situacao || 'ideia',
    favorita: !!o.favorita,
    colecoes: lista(o.colecoes),
    ia: {
      ...ia,
      estado: ia.estado || (imagemIds.length ? 'pendente' : 'sem-imagem'),
      sugestoes: ia.sugestoes || null,
      vetor: ia.vetor || null,
    },
  };
}

function criarLoja(loja, { completar = (o) => ({ ...o }), comAtualizacao = false } = {}) {
  return {
    async listar() {
      return (await transacao(loja, 'readonly', (tx) => tx.objectStore(loja).getAll())) || [];
    },
    async obter(id) {
      if (id == null) return null;
      return (await transacao(loja, 'readonly', (tx) => tx.objectStore(loja).get(id))) || null;
    },
    /** opcoes.manterDatas: não mexe em atualizadaEm (restauração de backup, desfazer). */
    async salvar(obj, opcoes = {}) {
      const agora = Date.now();
      const o = completar(obj);
      o.id = obj.id || novoId();
      if (loja !== 'imagens') o.criadaEm = obj.criadaEm || agora;
      if (comAtualizacao) o.atualizadaEm = opcoes.manterDatas && obj.atualizadaEm ? obj.atualizadaEm : agora;
      await transacao(loja, 'readwrite', (tx) => tx.objectStore(loja).put(o));
      avisar(loja, o.id);
      return o;
    },
    async apagar(id) {
      await transacao(loja, 'readwrite', (tx) => tx.objectStore(loja).delete(id));
      avisar(loja, id);
    },
  };
}

export const ideias = criarLoja('ideias', { completar: novaIdeia, comAtualizacao: true });
export const imagens = criarLoja('imagens');
export const colecoes = criarLoja('colecoes', { completar: (o) => ({ ...o, nome: texto(o.nome).trim() }) });
export const fotosCorpo = criarLoja('fotosCorpo', {
  completar: (o) => ({ ...o, titulo: texto(o.titulo), parte: o.parte || null, notas: texto(o.notas) }),
});
export const simulacoes = criarLoja('simulacoes', {
  completar: (o) => ({ ...o, titulo: texto(o.titulo), camadas: Array.isArray(o.camadas) ? o.camadas : [] }),
  comAtualizacao: true,
});

export const ajustes = {
  async obter(chave, padrao = null) {
    const r = await transacao('ajustes', 'readonly', (tx) => tx.objectStore('ajustes').get(chave));
    return r === undefined ? padrao : r.valor;
  },
  async salvar(chave, valor) {
    await transacao('ajustes', 'readwrite', (tx) => tx.objectStore('ajustes').put({ chave, valor }));
    avisar('ajustes', chave);
    return valor;
  },
};

/** Lê, altera e grava uma ideia na mesma transação, para a análise em segundo plano nunca passar por cima da edição. */
export async function mudarIdeia(id, fn, { manterDatas = false } = {}) {
  let nova = null;
  await transacao('ideias', 'readwrite', (tx) => {
    const loja = tx.objectStore('ideias');
    const pedido = loja.get(id);
    pedido.onsuccess = () => {
      if (!pedido.result) return;
      try {
        const o = { ...pedido.result, ia: { ...pedido.result.ia } };
        const r = fn(o) || o;
        nova = novaIdeia({ ...r, id });
        nova.criadaEm = pedido.result.criadaEm;
        nova.atualizadaEm = manterDatas ? pedido.result.atualizadaEm : Date.now();
        loja.put(nova);
      } catch (e) {
        console.error(e);
        tx.abort();
      }
    };
    return null;
  });
  if (nova) avisar('ideias', id);
  return nova;
}

// ---------------------------------------------------------------- imagens sem dono

const TRAVA = 'meu-flash-imagens';
const travas = () => globalThis.navigator?.locks;
let segurando = 0;

/** Enquanto fn corre, nenhuma aba faz faxina: há imagens gravadas cuja ideia ainda não foi gravada ou pode voltar. */
export async function segurarImagens(fn) {
  segurando += 1;
  try {
    let resposta;
    let rodou = false;
    const correr = () => { rodou = true; resposta = Promise.resolve().then(fn); return resposta; };
    if (travas()) {
      try { return await travas().request(TRAVA, { mode: 'shared' }, correr); } catch (e) { if (rodou) throw e; }
    }
    return await correr();
  } finally { segurando -= 1; }
}

/**
 * Remove imagens que nenhuma ideia ou simulação usa: as da lista, ou todas quando a lista é null.
 * Confere e apaga na mesma transação. Se alguém está segurando imagens, não faz nada: fica para a próxima abertura.
 */
export async function limparImagensSoltas(candidatas = null) {
  if (segurando || (candidatas && !candidatas.length)) return 0;
  const limpar = async () => {
    const saem = [];
    await transacao(['ideias', 'simulacoes', 'imagens'], 'readwrite', (tx) => {
      const usadas = new Set();
      const imgs = tx.objectStore('imagens');
      tx.objectStore('ideias').getAll().onsuccess = (e) => { for (const i of e.target.result) for (const x of i.imagemIds || []) usadas.add(x); };
      tx.objectStore('simulacoes').getAll().onsuccess = (e) => {
        for (const s of e.target.result) {
          if (s.imagemId) usadas.add(s.imagemId);
          for (const c of s.camadas || []) if (c?.imagemId) usadas.add(c.imagemId);
        }
      };
      imgs.getAllKeys().onsuccess = (e) => {
        const alvo = candidatas ? new Set(candidatas) : null;
        for (const id of e.target.result) if (!usadas.has(id) && (!alvo || alvo.has(id))) { saem.push(id); imgs.delete(id); }
      };
      return null;
    });
    for (const id of saem) avisar('imagens', id);
    return saem.length;
  };
  if (!travas()) return limpar();
  return travas().request(TRAVA, { ifAvailable: true }, (livre) => (livre ? limpar() : 0));
}

/** Apaga o conteúdo de todas as lojas. */
export async function apagarTudo() {
  const todas = [...LOJAS, 'ajustes'];
  await transacao(todas, 'readwrite', (tx) => {
    for (const l of todas) tx.objectStore(l).clear();
    return null;
  });
  for (const l of todas) avisar(l, null);
}

// ---------------------------------------------------------------- imagens

/** Dimensões que cabem em `max` de lado, sem nunca ampliar. */
export function caber(largura, altura, max) {
  const f = Math.min(1, max / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) };
}

async function pareceHeic(blob) {
  if (/hei[cf]/i.test(blob.type) || /\.hei[cf]$/i.test(blob.name || '')) return true;
  try {
    const b = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const marca = String.fromCharCode(...b.slice(4, 12));
    return /^ftyp(heic|heix|hevc|heim|heis|mif1|msf1)/.test(marca);
  } catch {
    return false;
  }
}

async function decodificar(blob) {
  if (globalThis.createImageBitmap) {
    try {
      const b = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      if (b.width && b.height) return { fonte: b, largura: b.width, altura: b.height, soltar: () => b.close?.() };
    } catch { /* tenta pelo elemento <img>, que aceita mais formatos */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // SVG sem tamanho próprio chega com 0: usa um quadrado confortável.
    const largura = img.naturalWidth || 1024;
    const altura = img.naturalHeight || 1024;
    return { fonte: img, largura, altura, soltar: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function novaTela(largura, altura) {
  const c = document.createElement('canvas');
  c.width = largura;
  c.height = altura;
  return c;
}

function desenharEm(fonte, deL, deA, paraL, paraA) {
  // Reduz pela metade em passos: linha fina de tatuagem serrilha num salto só.
  let atual = fonte;
  let l = deL;
  let a = deA;
  while (l > paraL * 2 && a > paraA * 2) {
    const c = novaTela(Math.round(l / 2), Math.round(a / 2));
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(atual, 0, 0, c.width, c.height);
    if (atual !== fonte && atual.getContext) atual.width = 0;
    atual = c;
    l = c.width;
    a = c.height;
  }
  const c = novaTela(paraL, paraA);
  const x = c.getContext('2d');
  if (!x) throw new Error('sem contexto 2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(atual, 0, 0, paraL, paraA);
  if (atual !== fonte && atual.getContext) atual.width = 0;
  return c;
}

function temTransparencia(canvas) {
  const m = caber(canvas.width, canvas.height, 96);
  const c = novaTela(m.largura, m.altura);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(canvas, 0, 0, m.largura, m.altura);
  const d = x.getImageData(0, 0, m.largura, m.altura).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

const paraBlob = (canvas, tipo, q) => new Promise((ok) => canvas.toBlob(ok, tipo, q));

async function codificar(canvas, qualidade, transparente) {
  let b = await paraBlob(canvas, 'image/webp', qualidade);
  if (b?.type === 'image/webp') return b;
  // Safari não grava WebP: PNG só quando há transparência a preservar.
  b = await paraBlob(canvas, transparente ? 'image/png' : 'image/jpeg', qualidade);
  if (!b) throw new Error('codificação falhou');
  return b;
}

/** Reduz sem gravar: { blob, mini, largura, altura }. Lança ErroApp se a imagem não abrir. */
export async function prepararImagem(blob) {
  if (!blob || !blob.size) throw new ErroApp('imagem-ilegivel', 'Este arquivo está vazio. Escolha outra imagem.');
  let origem;
  try {
    origem = await decodificar(blob);
  } catch (e) {
    if (await pareceHeic(blob)) {
      throw new ErroApp('imagem-ilegivel', 'Esta foto está em HEIC, formato que este navegador não abre. Converta para JPG ou tire um print dela e adicione o print.', e);
    }
    throw new ErroApp('imagem-ilegivel', 'Não consegui abrir esta imagem. O arquivo pode estar corrompido ou não ser uma foto. Tente JPG, PNG ou WebP.', e);
  }
  try {
    const g = caber(origem.largura, origem.altura, LADO_MAXIMO);
    const grande = desenharEm(origem.fonte, origem.largura, origem.altura, g.largura, g.altura);
    const transparente = temTransparencia(grande);
    const m = caber(g.largura, g.altura, LADO_MINI);
    const pequena = desenharEm(grande, g.largura, g.altura, m.largura, m.altura);
    const [principal, mini] = [await codificar(grande, 0.88, transparente), await codificar(pequena, 0.8, transparente)];
    grande.width = 0;
    pequena.width = 0;
    return { blob: principal, mini, largura: g.largura, altura: g.altura };
  } catch (e) {
    throw new ErroApp('imagem-ilegivel', 'O aparelho ficou sem memória para tratar esta imagem. Feche outros apps ou use uma versão menor dela.', e);
  } finally {
    origem.soltar();
  }
}

/** Reduz para no máximo 1600 px (mini 480 px), respeita a orientação da câmera, grava e devolve a Imagem. */
export async function guardarImagem(blob) {
  return imagens.salvar(await prepararImagem(blob));
}
