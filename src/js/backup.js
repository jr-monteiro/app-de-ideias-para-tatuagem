// Backup em .zip: dados.json + imagens. O arquivo importado é tratado como não confiável:
// cada campo é conferido, tipos de imagem são lidos dos bytes e nada vira HTML.
import { Zip, ZipPassThrough, ZipDeflate, unzipSync, strToU8, strFromU8 } from 'fflate';
import * as db from './db.js';
import { ESTILOS, TEMAS, CORES, PARTES, TAMANHOS, SITUACOES } from './catalogo.js';

const { ErroApp } = db;
const FORMATO = 1;
const MB = 1024 * 1024;
const LIMITES = { arquivo: 2000 * MB, entrada: 40 * MB, lote: 48 * MB, pixels: 50e6, dados: 150 * MB, entradas: 60000, itens: 20000 };
const NOME_ENTRADA = /^(imagens|corpo|simulacoes)\/[\w.-]{1,120}$/;
const ID = /^[\w-]{1,80}$/;

// ---------------------------------------------------------------- bytes

const paraB64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 8192) t += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(t); };
const deB64 = (t) => { const b = atob(t); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const vetorParaTexto = (v) => (v?.length ? paraB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) : null);
function textoParaVetor(t) {
  if (typeof t !== 'string' || t.length > 20000) return null;
  try {
    const u = deB64(t);
    if (!u.length || u.length % 4) return null;
    const v = new Float32Array(u.buffer);
    return v.every(Number.isFinite) ? v : null;
  } catch { return null; }
}

let tabelaCrc = null;
export function crc32(u8) {
  tabelaCrc ||= Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; return c; });
  let c = -1;
  for (let i = 0; i < u8.length; i++) c = (c >>> 8) ^ tabelaCrc[(c ^ u8[i]) & 255];
  return ~c >>> 0;
}

/** Nome -> CRC-32 do índice do zip. O descompactador não confere isto, e um byte trocado viraria imagem estragada em silêncio. */
function crcsDoZip(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const r = new Map();
  let fim = u8.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim -= 1;
  if (fim < 0) return r;
  let o = v.getUint32(fim + 16, true);
  while (o + 46 <= u8.length && v.getUint32(o, true) === 0x02014b50) {
    const n = v.getUint16(o + 28, true);
    r.set(strFromU8(u8.subarray(o + 46, o + 46 + n)), v.getUint32(o + 16, true));
    o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  return r;
}

/** { largura, altura } lidas do cabeçalho, sem decodificar; null quando não acha. Barra a imagem que caberia no zip mas não na memória. */
export function medidasDaImagem(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const t = tipoDeImagem(b);
  try {
    if (t === 'image/png') return { largura: v.getUint32(16), altura: v.getUint32(20) };
    if (t === 'image/gif') return { largura: v.getUint16(6, true), altura: v.getUint16(8, true) };
    if (t === 'image/webp') {
      const q = String.fromCharCode(...b.subarray(12, 16));
      const tres = (o) => v.getUint16(o, true) + (b[o + 2] << 16) + 1;
      if (q === 'VP8X') return { largura: tres(24), altura: tres(27) };
      if (q === 'VP8L') { const n = v.getUint32(21, true); return { largura: (n & 0x3fff) + 1, altura: ((n >>> 14) & 0x3fff) + 1 }; }
      if (q === 'VP8 ') return { largura: v.getUint16(26, true) & 0x3fff, altura: v.getUint16(28, true) & 0x3fff };
    }
    if (t === 'image/jpeg') {
      for (let o = 2; o < b.length - 9;) {
        if (b[o] !== 0xff) return null;
        const m = b[o + 1];
        if (m === 0xff) { o += 1; continue; }
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { largura: v.getUint16(o + 7), altura: v.getUint16(o + 5) };
        o += 2 + v.getUint16(o + 2);
      }
    }
  } catch { /* cabeçalho cortado */ }
  return null;
}

/** Tipo pelo conteúdo, nunca pelo nome. SVG e o que não for foto ficam de fora. */
export function tipoDeImagem(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const t = String.fromCharCode(...b.subarray(0, 12));
  if (t.startsWith('RIFF') && t.endsWith('WEBP')) return 'image/webp';
  if (t.startsWith('GIF8')) return 'image/gif';
  return null;
}
const extensao = (tipo) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' })[tipo] || 'bin';

// ---------------------------------------------------------------- exportar

const dois = (n) => String(n).padStart(2, '0');
/** Nome novo a cada backup, com data e hora; `usados` evita repetir dentro do mesmo minuto. */
export function nomeDoArquivo(d = new Date(), usados = new Set()) {
  const base = `meu-flash-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}-${dois(d.getHours())}${dois(d.getMinutes())}`;
  let nome = `${base}.zip`;
  for (let k = 2; usados.has(nome); k++) nome = `${base}-${k}.zip`;
  return nome;
}

/**
 * Devolve o Blob .zip. Um arquivo que o aparelho não consiga mais ler não impede o backup do resto: vai para aoFalhar(quantos).
 * comCorpo: false deixa de fora as fotos do corpo e as simulações feitas sobre elas.
 */
export async function exportar({ comCorpo = true, aoProgredir, aoFalhar } = {}) {
  const [ideias, colecoes, imagens, fotos, sims] = await Promise.all([
    db.ideias.listar(), db.colecoes.listar(), db.imagens.listar(), comCorpo ? db.fotosCorpo.listar() : [], comCorpo ? db.simulacoes.listar() : [],
  ]);
  const partes = [];
  let falha = null;
  const zip = new Zip((erro, pedaco) => { if (erro) falha = erro; else partes.push(pedaco); });
  const total = imagens.length + fotos.length + sims.length;
  let feito = 0;

  let ilegiveis = 0;
  const incluir = async (nome, blob) => {
    let u;
    try { u = new Uint8Array(await blob.arrayBuffer()); } catch (e) { console.warn(`Não consegui ler ${nome}`, e); return null; }
    const e = new ZipPassThrough(nome); // imagens já são comprimidas
    zip.add(e);
    e.push(u, true);
    if (falha) throw falha;
    return nome;
  };
  const comImagem = async (pasta, o) => {
    const { blob, mini, ...resto } = o;
    const r = { ...resto };
    if (mini) r.mini = await incluir(`${pasta}/${o.id}-mini.${extensao(mini.type)}`, mini);
    if (blob) r.arquivo = await incluir(`${pasta}/${o.id}.${extensao(blob.type)}`, blob);
    if (!r.arquivo) { ilegiveis += 1; r.arquivo = r.mini; } // salva ao menos a miniatura
    aoProgredir?.({ feito: ++feito, total });
    return r;
  };

  const dados = {
    app: 'meu-flash', formato: FORMATO, criadoEm: Date.now(), comCorpo,
    ideias: ideias.map((i) => ({ ...i, ia: { ...i.ia, vetor: vetorParaTexto(i.ia.vetor), sugestoes: i.ia.sugestoes ? { ...i.ia.sugestoes, vetor: undefined } : null } })),
    colecoes, imagens: [], fotosCorpo: [], simulacoes: [],
  };
  for (const im of imagens) dados.imagens.push(await comImagem('imagens', im));
  for (const f of fotos) dados.fotosCorpo.push(await comImagem('corpo', f));
  for (const s of sims) {
    // Blobs dentro da simulação (prévia, máscaras) viram arquivos, onde quer que estejam.
    let k = 0;
    const trocar = async (v) => {
      if (v instanceof Blob) {
        const nome = `simulacoes/${s.id}-${k++}.${extensao(v.type)}`;
        if (await incluir(nome, v)) return { $blob: nome };
        ilegiveis += 1;
        return null;
      }
      if (ArrayBuffer.isView(v)) return Array.from(v);
      if (Array.isArray(v)) { const r = []; for (const x of v) r.push(await trocar(x)); return r; }
      if (v && typeof v === 'object') { const r = {}; for (const [c, x] of Object.entries(v)) r[c] = await trocar(x); return r; }
      return v;
    };
    dados.simulacoes.push(await trocar(s));
    aoProgredir?.({ feito: ++feito, total });
  }
  const d = new ZipDeflate('dados.json', { level: 6 });
  zip.add(d);
  d.push(strToU8(JSON.stringify(dados)), true);
  zip.end();
  if (falha) throw falha;
  if (ilegiveis) aoFalhar?.(ilegiveis);
  return new Blob(partes, { type: 'application/zip' });
}

// ---------------------------------------------------------------- conferência do que chega

const objeto = (v) => v && typeof v === 'object' && !Array.isArray(v);
const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const id = (v) => (typeof v === 'string' && ID.test(v) ? v : null);
const num = (v, min, max, padrao) => (Number.isFinite(v) && v >= min && v <= max ? v : padrao);
const quando = (v) => num(v, 1, Date.now() + 864e5, Date.now());
const lista = (v, max, f) => (Array.isArray(v) ? [...new Set(v.slice(0, max).map(f).filter(Boolean))] : []);
const conhecido = (cat) => { const s = new Set(cat.map((x) => x.id)); return (v) => (s.has(v) ? v : null); };
const doCatalogo = { estilos: conhecido(ESTILOS), temas: conhecido(TEMAS), cor: conhecido(CORES), partes: conhecido(PARTES), tamanho: conhecido(TAMANHOS), situacao: conhecido(SITUACOES) };

/** Cópia só com dados simples, com profundidade e tamanhos limitados. */
function simples(v, nivel = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') return v.slice(0, 5000);
  if (nivel > 6 || typeof v !== 'object') return null;
  if (Array.isArray(v)) return v.slice(0, 20000).map((x) => simples(x, nivel + 1));
  const r = {};
  for (const [k, x] of Object.entries(v).slice(0, 200)) if (/^[$\w-]{1,60}$/.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k)) r[k] = simples(x, nivel + 1);
  return r;
}

export function conferirIdeia(o) {
  if (!objeto(o) || !id(o.id)) return null;
  const ia = objeto(o.ia) ? o.ia : {};
  const imagemIds = lista(o.imagemIds, 200, id);
  const estado = ['sem-imagem', 'pendente', 'duvida', 'confirmada'].includes(ia.estado) ? ia.estado : null;
  const criadaEm = quando(o.criadaEm);
  return {
    id: o.id,
    titulo: txt(o.titulo, 200), notas: txt(o.notas, 20000), link: txt(o.link, 2000), tatuador: txt(o.tatuador, 200),
    imagemIds,
    estilos: lista(o.estilos, 30, doCatalogo.estilos), temas: lista(o.temas, 30, doCatalogo.temas),
    elementos: lista(o.elementos, 60, (v) => txt(v, 60).trim()), partes: lista(o.partes, 60, doCatalogo.partes),
    cor: doCatalogo.cor(o.cor), tamanho: doCatalogo.tamanho(o.tamanho), situacao: doCatalogo.situacao(o.situacao) || 'ideia',
    favorita: o.favorita === true,
    colecoes: lista(o.colecoes, 200, id),
    ia: {
      estado: imagemIds.length ? (estado && estado !== 'sem-imagem' ? estado : 'pendente') : 'sem-imagem',
      sugestoes: objeto(ia.sugestoes) ? conferirSugestoes(ia.sugestoes) : null,
      vetor: textoParaVetor(ia.vetor),
      ...(ia.adiada === true ? { adiada: true } : {}),
    },
    criadaEm,
    atualizadaEm: Math.max(criadaEm, quando(o.atualizadaEm)),
  };
}
function conferirSugestoes(s) {
  const pares = (v) => (Array.isArray(v) ? v.slice(0, 30).filter((x) => objeto(x) && typeof x.id === 'string').map((x) => ({ id: txt(x.id, 60), p: num(x.p, 0, 1, 0) })) : []);
  return {
    estilos: pares(s.estilos), temas: pares(s.temas), elementos: pares(s.elementos),
    cor: pares([s.cor])[0] || null, confianca: s.confianca === 'alta' ? 'alta' : 'duvida',
    candidatos: lista(s.candidatos, 3, doCatalogo.estilos),
    pTatuagem: num(s.pTatuagem, 0, 1, null), corMedida: objeto(s.corMedida) ? simples(s.corMedida) : null,
  };
}

// ---------------------------------------------------------------- importar

const invalido = (m, causa) => new ErroApp('invalido', m, causa);

function abrirZip(bytes) {
  const nomes = new Map();
  try {
    unzipSync(bytes, { filter: (f) => { if (nomes.size >= LIMITES.entradas) throw new Error('entradas demais'); nomes.set(f.name, f.originalSize); return false; } });
  } catch (e) {
    throw invalido('Este arquivo não abre como backup. Escolha o .zip que o Meu Flash gerou, sem descompactar nem renomear.', e);
  }
  let crcs = new Map();
  try { crcs = crcsDoZip(bytes); } catch { /* índice fora do comum: vale só a conferência de cada imagem */ }
  const extrair = (quais) => {
    const q = new Set(quais);
    const r = unzipSync(bytes, { filter: (f) => q.has(f.name) });
    for (const [nome, u] of Object.entries(r)) if (crcs.has(nome) && crc32(u) !== crcs.get(nome)) delete r[nome];
    return r;
  };
  return { nomes, extrair };
}

/** Confere se a imagem abre de verdade, quando há navegador para isso. */
async function abre(blob) {
  if (!blob?.size) return false;
  if (!globalThis.createImageBitmap) return true;
  try { (await createImageBitmap(blob)).close?.(); return true; } catch { return false; }
}

/**
 * Mescla o backup ao que já existe. Mesmo id: fica a versão alterada por último. Coleções de mesmo nome se fundem.
 * Devolve { ideias:{novas,atualizadas,iguais}, imagens, fotosCorpo, simulacoes, ignoradas, total }.
 */
export const importar = (arquivo, opcoes) => db.segurarImagens(() => importarDeFato(arquivo, opcoes));

async function importarDeFato(arquivo, { aoProgredir } = {}) {
  if (!arquivo || arquivo.size > LIMITES.arquivo) throw invalido('Este arquivo é grande demais para ser um backup do Meu Flash.');
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const { nomes, extrair } = abrirZip(bytes);
  if (!nomes.has('dados.json')) throw invalido('Este .zip não é um backup do Meu Flash: falta o arquivo de dados.');
  if (nomes.get('dados.json') > LIMITES.dados) throw invalido('Os dados deste backup passam do tamanho aceito.');
  let dados;
  try { dados = JSON.parse(strFromU8(extrair(['dados.json'])['dados.json'])); } catch (e) {
    throw invalido('O backup está danificado e não pôde ser lido. Tente outra cópia do arquivo.', e);
  }
  if (!objeto(dados) || dados.app !== 'meu-flash') throw invalido('Este .zip não é um backup do Meu Flash.');
  if (!(dados.formato >= 1)) throw invalido('O backup está danificado e não pôde ser lido. Tente outra cópia do arquivo.');
  if (dados.formato > FORMATO) throw invalido('Este backup foi feito por uma versão mais nova do app. Atualize o Meu Flash e importe de novo.');
  const itens = (k) => (Array.isArray(dados[k]) ? dados[k].slice(0, LIMITES.itens) : []);

  const r = { ideias: { novas: 0, atualizadas: 0, iguais: 0 }, imagens: 0, fotosCorpo: 0, simulacoes: 0, ignoradas: 0 };
  const total = itens('imagens').length + itens('fotosCorpo').length + itens('ideias').length + itens('simulacoes').length;
  r.total = total;
  let feito = 0;
  const passo = () => aoProgredir?.({ feito: ++feito, total });

  const nomeValido = (n) => typeof n === 'string' && NOME_ENTRADA.test(n) && nomes.has(n) && nomes.get(n) <= LIMITES.entrada;
  const paraBlob = (u) => {
    const t = tipoDeImagem(u);
    const m = t && medidasDaImagem(u);
    return t && !(m && m.largura * m.altura > LIMITES.pixels) ? new Blob([u], { type: t }) : null;
  };
  // Um arquivo estragado no meio do lote não pode levar os vizinhos junto.
  const abertos = (quais) => {
    try { return extrair(quais); } catch { /* um por um */ }
    const r = {};
    for (const q of quais) { try { Object.assign(r, extrair([q])); } catch { /* este fica de fora */ } }
    return r;
  };

  const comImagens = async (chave, loja, montar) => {
    const existentes = new Map((await loja.listar()).map((x) => [x.id, x]));
    const fila = [];
    for (const o of itens(chave)) {
      const temId = objeto(o) && id(o.id);
      const minha = temId && existentes.get(o.id);
      // Já está aqui e abre: nada a fazer. Se a daqui estragou, a do backup entra no lugar.
      if (minha && (!nomeValido(o.arquivo) || (minha !== true && await abre(minha.blob)))) { passo(); continue; }
      if (minha === true) { passo(); continue; }
      if (temId && nomeValido(o.arquivo)) { existentes.set(o.id, minha || true); fila.push(o); continue; }
      r.ignoradas += 1;
      passo();
    }
    const peso = (o) => nomes.get(o.arquivo) + (nomeValido(o.mini) ? nomes.get(o.mini) : 0);
    while (fila.length) {
      const lote = [fila.shift()];
      let soma = peso(lote[0]);
      while (fila.length && lote.length < 20 && soma + peso(fila[0]) <= LIMITES.lote) { soma += peso(fila[0]); lote.push(fila.shift()); }
      const arqs = abertos(lote.flatMap((o) => [o.arquivo, nomeValido(o.mini) ? o.mini : null]).filter(Boolean));
      for (const o of lote) {
        const blob = paraBlob(arqs[o.arquivo]);
        let mini = paraBlob(arqs[o.mini]);
        let medidas = { largura: num(o.largura, 1, 20000, 0), altura: num(o.altura, 1, 20000, 0) };
        let ok = !!blob && await abre(blob);
        if (ok && (!mini || !medidas.largura || !medidas.altura || !(await abre(mini)))) {
          try { const p = await db.prepararImagem(blob); mini = p.mini; medidas = { largura: p.largura, altura: p.altura }; } catch { ok = false; }
        }
        if (ok) {
          await loja.salvar({ ...montar(o), id: o.id, blob, mini, ...medidas });
          r[chave] += 1;
        } else {
          if (existentes.get(o.id) === true) existentes.delete(o.id);
          r.ignoradas += 1;
        }
        passo();
      }
    }
    return existentes;
  };

  const imagensOk = await comImagens('imagens', db.imagens, () => ({}));

  const minhas = await db.colecoes.listar();
  const mapa = new Map();
  for (const c of itens('colecoes')) {
    const nome = objeto(c) && id(c.id) ? txt(c.nome, 60).trim() : '';
    if (!nome) continue;
    let igual = minhas.find((m) => m.id === c.id) || minhas.find((m) => m.nome.localeCompare(nome, 'pt-BR', { sensitivity: 'base' }) === 0);
    if (!igual) { igual = await db.colecoes.salvar({ id: c.id, nome, criadaEm: quando(c.criadaEm) }); minhas.push(igual); }
    mapa.set(c.id, igual.id);
  }

  const fotosOk = await comImagens('fotosCorpo', db.fotosCorpo, (o) => ({
    ...simples(Object.fromEntries(Object.entries(o).filter(([k]) => !['arquivo', 'mini', 'blob'].includes(k)))),
    titulo: txt(o.titulo, 200), parte: doCatalogo.partes(o.parte), notas: txt(o.notas, 20000), criadaEm: quando(o.criadaEm),
  }));

  for (const bruto of itens('ideias')) {
    const o = conferirIdeia(bruto);
    passo();
    if (!o) { r.ignoradas += 1; continue; }
    o.imagemIds = o.imagemIds.filter((x) => imagensOk.has(x));
    if (!o.imagemIds.length) o.ia = { estado: 'sem-imagem', sugestoes: null, vetor: null };
    o.colecoes = [...new Set(o.colecoes.map((x) => mapa.get(x)).filter(Boolean))];
    const atual = await db.ideias.obter(o.id);
    // Mesma versão, mas aqui faltam imagens que o backup trouxe (importação anterior de uma cópia danificada): completa.
    const faltava = atual && atual.atualizadaEm === o.atualizadaEm && o.imagemIds.some((x) => !atual.imagemIds.includes(x));
    if (atual && atual.atualizadaEm >= o.atualizadaEm && !faltava) { r.ideias.iguais += 1; continue; }
    await db.ideias.salvar(o, { manterDatas: true });
    r.ideias[atual ? 'atualizadas' : 'novas'] += 1;
  }

  for (const bruto of itens('simulacoes')) {
    passo();
    if (!objeto(bruto) || !id(bruto.id) || !fotosOk.has(bruto.fotoCorpoId)) { r.ignoradas += 1; continue; }
    const atual = await db.simulacoes.obter(bruto.id);
    const atualizadaEm = quando(bruto.atualizadaEm);
    if (atual && atual.atualizadaEm >= atualizadaEm) continue;
    const s = simples(bruto);
    const quais = [];
    const achar = (v) => {
      if (!v || typeof v !== 'object') return;
      if (typeof v.$blob === 'string') { if (nomeValido(v.$blob)) quais.push(v.$blob); } else Object.values(v).forEach(achar);
    };
    achar(s);
    const arqs = abertos(quais);
    const repor = (v) => {
      if (!v || typeof v !== 'object') return v;
      if (typeof v.$blob === 'string') return paraBlob(arqs[v.$blob]);
      for (const k of Object.keys(v)) v[k] = repor(v[k]);
      return v;
    };
    repor(s);
    s.titulo = txt(bruto.titulo, 200);
    s.ideiaId = id(bruto.ideiaId);
    s.imagemId = id(bruto.imagemId);
    s.camadas = (Array.isArray(s.camadas) ? s.camadas : []).filter((c) => objeto(c) && imagensOk.has(c.imagemId)).slice(0, 40);
    s.criadaEm = quando(bruto.criadaEm);
    s.atualizadaEm = Math.max(s.criadaEm, atualizadaEm);
    await db.simulacoes.salvar(s, { manterDatas: true });
    r.simulacoes += 1;
  }
  return r;
}

// ---------------------------------------------------------------- lembrete

const DIA = 864e5;

/** Texto do lembrete, ou null. 30 dias desde o último backup (ou da primeira ideia) ou 20 ideias novas. */
export function textoDoLembrete({ ideias, ultimo = 0, adiadoAte = 0, agora = Date.now() }) {
  if (!ideias.length || agora < adiadoAte) return null;
  const novas = ideias.filter((i) => i.criadaEm > ultimo).length;
  if (!novas && !ideias.some((i) => i.atualizadaEm > ultimo)) return null;
  const inicio = ultimo || Math.min(...ideias.map((i) => i.criadaEm));
  const dias = Math.floor((agora - inicio) / DIA);
  if (novas >= 20) return ultimo ? `${novas} ideias novas desde o último backup` : `${novas} ideias guardadas e nenhum backup ainda`;
  if (dias >= 30) return ultimo ? `Último backup há ${dias} dias` : 'Suas ideias só existem neste aparelho';
  return null;
}
