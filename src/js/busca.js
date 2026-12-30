// Busca e filtros sobre as ideias. Puro: sem DOM e sem banco, testável no Node.
import {
  ESTILOS, TEMAS, ELEMENTOS, CORES, PARTES, TAMANHOS, SITUACOES,
} from './catalogo.js';

/** Minúsculas, sem acento, espaços simples. */
export function normalizar(t) {
  return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

// Palavras que não ajudam a procurar.
const VAZIAS = new Set(('a o as os um uma uns umas de da do das dos em no na nos nas num numa com sem por para pra pro ' +
  'e ou que eu meu minha meus minhas ao aos the of and tatuagem tatuagens tattoo tattoos tatoo tatto ' +
  'ideia ideias estilo quero queria desenho desenhos').split(' '));

/** Singular aproximado do português, aplicado igual ao catálogo e ao que se digita. */
function radical(p) {
  if (p.length < 4 || !p.endsWith('s') || /(ss|us|is)$/.test(p)) {
    if (p.length < 5 || !/[aeo]is$/.test(p)) return p; // lotus, tenis, jesus
  }
  if (/(oes|aes)$/.test(p)) return p.slice(0, -3) + 'ao';
  if (/[aeo]is$/.test(p)) return p.slice(0, -2) + 'l';
  if (p.endsWith('ns')) return p.slice(0, -2) + 'm';
  if (p.length > 4 && /[rz]es$/.test(p)) return p.slice(0, -2);
  return p.slice(0, -1);
}

const palavras = (t) => normalizar(t).split(/[^a-z0-9]+/).filter(Boolean);
/** Palavras úteis, no singular. Se só houver palavras vazias, elas ficam. */
function termos(t) {
  const p = palavras(t);
  const uteis = p.filter((x) => !VAZIAS.has(x));
  return (uteis.length ? uteis : p).map(radical);
}

/* ---------- Vocabulário do catálogo ---------- */

const EXTRAS = {
  cores: {
    colorida: ['colorido', 'cor', 'cores', 'em cores', 'color', 'multicolorida'],
    'preto-cinza': ['preto e branco', 'pb', 'cinza', 'sombreada', 'sombreado', 'black and grey', 'black and gray', 'black & grey'],
    preto: ['preto', 'preta', 'tinta preta', 'preto puro', 'black'],
  },
  tamanhos: {
    pequena: ['pequeno', 'pequenininha', 'pequenininho', 'mini', 'miúda'],
    media: ['médio'],
    grande: ['grandona', 'grandão', 'enorme'],
    fechamento: ['fechado', 'fechada', 'manga fechada', 'corpo fechado'],
  },
  situacoes: {
    quero: ['quero fazer', 'vou fazer', 'para fazer'],
    agendada: ['agendado', 'marcada', 'marcado'],
    feita: ['feito', 'pronta', 'pronto', 'já fiz', 'já tenho'],
  },
};

export const GRUPOS = ['estilos', 'elementos', 'temas', 'cores', 'partes', 'tamanhos', 'situacoes'];
const LISTAS = { estilos: ESTILOS, elementos: ELEMENTOS, temas: TEMAS, cores: CORES, partes: PARTES, tamanhos: TAMANHOS, situacoes: SITUACOES };

/** Itens do catálogo com suas expressões: { tipo, id, nome, expressoes: [{chave, partes, nome:bool}] } */
const ITENS = [];
const ITEM = new Map(); // 'tipo:id' -> item
const EXPRESSOES = new Map(); // expressão inteira -> [{item, forca}]
const VOCABULARIO = new Set(); // toda palavra do catálogo

for (const tipo of GRUPOS) {
  for (const x of LISTAS[tipo] || []) {
    const item = { tipo, id: x.id, nome: x.nome, expressoes: [] };
    const vistas = new Set();
    const por = (texto, forca) => {
      const partes = termos(texto);
      const chave = partes.join(' ');
      if (!chave || vistas.has(chave)) return;
      vistas.add(chave);
      item.expressoes.push({ chave, partes, forca });
      partes.forEach((p) => VOCABULARIO.add(p));
      if (!EXPRESSOES.has(chave)) EXPRESSOES.set(chave, []);
      EXPRESSOES.get(chave).push({ item, forca });
    };
    por(x.nome, 3);
    for (const p of x.nome.split(/[/()]|\s+(?:e|ou)\s+/)) if (tipo !== 'cores' && tipo !== 'situacoes') por(p, 2.5);
    por(x.id.replace(/-/g, ' '), 2.5);
    for (const s of x.sinonimos || []) por(s, 2);
    for (const s of (EXTRAS[tipo] && EXTRAS[tipo][x.id]) || []) por(s, 2);
    if (tipo === 'partes' && x.grupo) por(x.grupo, 1);
    ITENS.push(item);
    ITEM.set(tipo + ':' + x.id, item);
  }
}

const temasDoElemento = new Map(ELEMENTOS.map((e) => [e.id, e.temas || []]));

/** Elemento em texto livre que coincide com um do catálogo conta como ele ("Crânio" = caveira). */
const cacheElemento = new Map();
function idElemento(valor) {
  if (ITEM.has('elementos:' + valor)) return valor;
  let r = cacheElemento.get(valor);
  if (r === undefined) {
    const achados = (EXPRESSOES.get(termos(valor).join(' ')) || []).filter((a) => a.item.tipo === 'elementos' && a.forca >= 2.5);
    r = achados.length ? achados[0].item.id : valor;
    if (cacheElemento.size > 5000) cacheElemento.clear();
    cacheElemento.set(valor, r);
  }
  return r;
}

/* ---------- Comparação de palavras ---------- */

/** Distância de edição com troca de letras vizinhas, limitada a `max`. */
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes2 = [], antes = [], agora = [];
  for (let j = 0; j <= b.length; j++) antes[j] = j;
  for (let i = 1; i <= a.length; i++) {
    agora = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(antes[j] + 1, agora[j - 1] + 1, antes[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, antes2[j - 2] + 1);
      agora[j] = d;
      if (d < menor) menor = d;
    }
    if (menor > max) return max + 1;
    antes2 = antes; antes = agora;
  }
  return antes[b.length];
}
const tolerancia = (n) => (n < 4 ? 0 : n < 8 ? 1 : 2);

/** 1 = igual; 0,8 = começa com; 0,5 = erro de digitação; 0 = nada. */
function nota(q, p, modo) {
  if (p === q) return 1;
  if (modo === 'igual') return 0;
  if (q.length >= 2 && p.length > q.length && p.startsWith(q)) return 0.8;
  if (modo === 'erro') {
    const t = tolerancia(q.length);
    if (t && distancia(q, p, t) <= t) return 0.5;
  }
  return 0;
}

/* ---------- Índice por ideia ---------- */

const CAMPOS = [['titulo', 5], ['tatuador', 3], ['notas', 1.5], ['link', 0.5]];
const cacheIdeia = new WeakMap();

function indice(ideia) {
  const c = cacheIdeia.get(ideia);
  if (c && c.versao === ideia.atualizadaEm) return c;
  const texto = new Map(); // palavra -> maior peso
  const por = (t, peso) => {
    for (const p of palavras(t)) {
      const r = radical(p);
      if (!VAZIAS.has(p) && (texto.get(r) || 0) < peso) texto.set(r, peso);
    }
  };
  for (const [campo, peso] of CAMPOS) if (ideia[campo]) por(ideia[campo], peso);

  const itens = new Map(); // 'tipo:id' -> peso
  const marcar = (tipo, id, peso) => {
    const k = tipo + ':' + id;
    if (ITEM.has(k) && (itens.get(k) || 0) < peso) itens.set(k, peso);
  };
  const el = [];
  for (const e of ideia.elementos || []) {
    const id = idElemento(e);
    el.push(id);
    marcar('elementos', id, 4);
    if (!ITEM.has('elementos:' + id)) por(id, 4);
    // Uma rosa aparece em "flores" mesmo sem o tema marcado, só que mais abaixo.
    for (const t of temasDoElemento.get(id) || []) marcar('temas', t, 1.5);
  }
  for (const id of ideia.estilos || []) marcar('estilos', id, 4);
  for (const id of ideia.temas || []) marcar('temas', id, 3);
  for (const id of ideia.partes || []) marcar('partes', id, 3);
  if (ideia.cor) marcar('cores', ideia.cor, 3);
  if (ideia.tamanho) marcar('tamanhos', ideia.tamanho, 2);
  marcar('situacoes', ideia.situacao || 'ideia', 2);

  const novo = {
    versao: ideia.atualizadaEm,
    texto,
    itens,
    grupos: {
      estilos: ideia.estilos || [],
      temas: ideia.temas || [],
      elementos: el,
      cores: ideia.cor ? [ideia.cor] : [],
      partes: ideia.partes || [],
      tamanhos: ideia.tamanho ? [ideia.tamanho] : [],
      situacoes: [ideia.situacao || 'ideia'],
    },
  };
  cacheIdeia.set(ideia, novo);
  return novo;
}

/** Prepara a pontuação de uma palavra digitada contra o catálogo e os textos das ideias. */
function prepararPalavra(q, indices) {
  // Do mais estrito ao mais tolerante, conforme a palavra exista ou não: "rosa" não traz
  // "rosário" e "gato" não vira "galo"; já "ros" completa, e "cavera" é corrigida.
  let modo = 'erro';
  const ver = (p) => {
    if (p === q && q.length > 2) modo = 'igual';
    else if (modo === 'erro' && q.length >= 2 && p.startsWith(q)) modo = 'comeco';
    return modo === 'igual';
  };
  let achou = false;
  for (const p of VOCABULARIO) if ((achou = ver(p))) break;
  if (!achou) fora: for (const ix of indices) for (const p of ix.texto.keys()) if (ver(p)) break fora;
  const porItem = new Map();
  for (const item of ITENS) {
    let melhor = 0;
    for (const ex of item.expressoes) {
      for (const p of ex.partes) {
        const s = nota(q, p, modo) * (ex.partes.length > 1 ? 0.7 : 1) * (ex.forca >= 2.5 ? 1 : 0.85);
        if (s > melhor) melhor = s;
      }
    }
    if (melhor) porItem.set(item.tipo + ':' + item.id, melhor);
  }
  const porPalavra = new Map();
  return (ix) => {
    let melhor = 0;
    for (const [k, peso] of ix.itens) {
      const s = porItem.get(k);
      if (s && s * peso > melhor) melhor = s * peso;
    }
    for (const [p, peso] of ix.texto) {
      let s = porPalavra.get(p);
      if (s === undefined) porPalavra.set(p, (s = nota(q, p, modo)));
      if (s && s * peso > melhor) melhor = s * peso;
    }
    return melhor;
  };
}

/* ---------- Busca ---------- */

const COMPARAR = {
  recentes: (a, b) => (b.criadaEm || 0) - (a.criadaEm || 0),
  antigas: (a, b) => (a.criadaEm || 0) - (b.criadaEm || 0),
};
const ordenador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

/**
 * Todas as palavras do texto precisam aparecer. Dentro de um grupo de filtro vale OU;
 * entre grupos, E. A contagem de cada grupo ignora o filtro do próprio grupo.
 */
export function buscar(ideias, f = {}) {
  const indices = ideias.map(indice);
  const texto = f.texto || '';
  const consulta = termos(texto).map((q) => prepararPalavra(q, indices));
  const filtros = GRUPOS.map((g) => {
    const v = f[g];
    if (!v || !v.length) return null;
    return new Set(g === 'elementos' ? v.map(idElemento) : v);
  });

  const contagens = Object.fromEntries(GRUPOS.map((g) => [g, {}]));
  const contar = (g, ids) => { for (const id of new Set(ids)) contagens[g][id] = (contagens[g][id] || 0) + 1; };

  const itens = [];
  const pontos = new Map();
  ideias.forEach((ideia, i) => {
    if (f.favoritas && !ideia.favorita) return;
    if (f.colecao && !(ideia.colecoes || []).includes(f.colecao)) return;
    const ix = indices[i];
    let total = 0;
    for (const pontuar of consulta) {
      const s = pontuar(ix);
      if (!s) return;
      total += s;
    }
    let falhas = 0, qual = -1;
    for (let g = 0; g < GRUPOS.length && falhas < 2; g++) {
      if (filtros[g] && !ix.grupos[GRUPOS[g]].some((id) => filtros[g].has(id))) { falhas++; qual = g; }
    }
    if (falhas === 0) {
      itens.push(ideia);
      pontos.set(ideia, total + (ideia.favorita ? 0.1 : 0));
      for (const g of GRUPOS) contar(g, ix.grupos[g]);
    } else if (falhas === 1) {
      contar(GRUPOS[qual], ix.grupos[GRUPOS[qual]]);
    }
  });

  const ordem = f.ordem || (consulta.length ? 'relevancia' : 'recentes');
  if (ordem === 'relevancia') {
    itens.sort((a, b) => pontos.get(b) - pontos.get(a) || COMPARAR.recentes(a, b));
  } else if (ordem === 'titulo') {
    // Sem título vai para o fim.
    itens.sort((a, b) => (!a.titulo - !b.titulo) || ordenador.compare(a.titulo || '', b.titulo || '') || COMPARAR.recentes(a, b));
  } else {
    itens.sort(COMPARAR[ordem] || COMPARAR.recentes);
  }
  return { itens, contagens };
}

/**
 * Sugestões para completar o que está sendo digitado.
 * `tipo` é a mesma chave dos filtros de buscar(); `n` é quantas ideias já têm o termo.
 */
export function sugerirTermos(texto, ideias = [], limite = 8) {
  const q = termos(texto);
  if (!q.length || !palavras(texto).some((p) => !VAZIAS.has(p))) return [];
  const usos = new Map();
  const livres = new Map();
  for (const ideia of ideias) {
    const { grupos } = indice(ideia);
    for (const g of GRUPOS) for (const id of new Set(grupos[g])) {
      const k = g + ':' + id;
      usos.set(k, (usos.get(k) || 0) + 1);
      if (g === 'elementos' && !ITEM.has(k)) livres.set(id, id);
    }
  }
  const alvos = ITENS.concat([...livres.keys()].map((id) => {
    const partes = termos(id);
    return { tipo: 'elementos', id, nome: id, expressoes: [{ chave: partes.join(' '), partes, forca: 3 }] };
  }));

  // "caveira old sch": tenta o texto todo e depois só o final, que é o que se está digitando.
  for (const comErro of [false, true]) {
    for (let i = 0; i < q.length; i++) {
      const cauda = q.slice(i);
      const achados = [];
      for (const item of alvos) {
        let melhor = 0;
        for (const ex of item.expressoes) {
          const s = notaExpressao(cauda, ex, comErro);
          if (s > melhor) melhor = s;
        }
        if (melhor) {
          const n = usos.get(item.tipo + ':' + item.id) || 0;
          achados.push({ tipo: item.tipo, id: item.id, nome: item.nome, n, s: melhor + Math.min(1, Math.log1p(n) / 4) });
        }
      }
      if (achados.length) {
        return achados.sort((a, b) => b.s - a.s || a.nome.length - b.nome.length || ordenador.compare(a.nome, b.nome))
          .slice(0, limite).map(({ tipo, id, nome, n }) => ({ tipo, id, nome, n }));
      }
    }
  }
  return [];
}

function notaExpressao(q, ex, comErro) {
  const chave = q.join(' ');
  if (ex.chave === chave) return ex.forca + 2;
  if (ex.chave.startsWith(chave)) return ex.forca + 1;
  // Cada palavra digitada tem de bater com alguma da expressão, em qualquer ordem.
  let soma = 0;
  for (const p of q) {
    let m = 0;
    for (const r of ex.partes) m = Math.max(m, nota(p, r, comErro ? 'erro' : 'comeco'));
    if (!m) return 0;
    soma += m;
  }
  return (ex.forca * soma) / q.length / 2;
}

const VAZIO = () => Object.fromEntries(GRUPOS.map((g) => [g, []]));
const MAX_PALAVRAS = Math.max(...[...EXPRESSOES.keys()].map((k) => k.split(' ').length));

/** Frase livre -> filtros reconhecidos + o que sobrou. */
export function interpretar(texto) {
  const filtros = VAZIO();
  const originais = String(texto ?? '').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  const lista = originais.map((o) => ({ o, n: normalizar(o) }));
  // "na mão", "nas costas": depois de no/na vem um lugar do corpo, se a palavra puder ser um.
  lista.forEach((x, i) => { x.lugar = i > 0 && /^(no|na|nos|nas)$/.test(lista[i - 1].n); });
  const uteis = lista.filter((x) => !VAZIAS.has(x.n)).map((x) => ({ ...x, r: radical(x.n) }));
  const resto = [];

  const usar = (achados, lugar) => {
    const partes = lugar ? achados.filter((a) => a.item.tipo === 'partes') : [];
    if (partes.length) achados = partes;
    const forca = Math.max(...achados.map((a) => a.forca));
    const fortes = achados.filter((a) => a.forca === forca);
    const tipo = GRUPOS.find((g) => fortes.some((a) => a.item.tipo === g));
    // "braço" vale para todas as partes que têm esse sinônimo (OU dentro do grupo); o nome
    // do grupo do corpo só entra quando nenhum sinônimo serviu.
    const todos = tipo === 'partes' ? achados.filter((a) => a.forca >= Math.min(2, forca)) : fortes;
    for (const { item } of todos) {
      if (item.tipo === tipo && !filtros[tipo].includes(item.id)) filtros[tipo].push(item.id);
    }
  };

  if (/\bquero fazer\b|\bvou fazer\b/.test(normalizar(texto))) filtros.situacoes.push('quero');
  for (let i = 0; i < uteis.length;) {
    if (/^favorit[ao]s?$/.test(uteis[i].n)) { filtros.favoritas = true; i++; continue; }
    if (uteis[i].n === 'fazer' && filtros.situacoes.includes('quero')) { i++; continue; }
    let andou = 0;
    for (let t = Math.min(MAX_PALAVRAS, uteis.length - i); t > 0; t--) {
      const achados = EXPRESSOES.get(uteis.slice(i, i + t).map((x) => x.r).join(' '));
      if (achados) { usar(achados, uteis[i].lugar); andou = t; break; }
    }
    if (!andou) {
      for (let t = Math.min(3, uteis.length - i); t > 0 && !andou; t--) {
        const chave = uteis.slice(i, i + t).map((x) => x.r).join(' ');
        const achados = maisProxima(chave);
        if (achados) { usar(achados, uteis[i].lugar); andou = t; }
      }
    }
    if (!andou) { resto.push(uteis[i].o); andou = 1; }
    i += andou;
  }
  return { filtros, resto: resto.join(' ') };
}

/** Expressão do catálogo a um erro de digitação de distância, se não houver ambiguidade. */
function maisProxima(chave) {
  const n = chave.length;
  if (n < 5) return null;
  // Se é o começo de uma palavra conhecida, não é erro: deixa para a busca livre.
  const max = n >= 9 ? 2 : 1;
  let menor = max + 1, melhores = [];
  for (const [k, v] of EXPRESSOES) {
    if (k.length < 4) continue;
    const d = distancia(chave, k, Math.min(max, menor));
    if (d < menor) { menor = d; melhores = [v]; } else if (d === menor && d <= max) melhores.push(v);
  }
  if (menor > max) return null;
  return melhores.sort((a, b) => Math.max(...b.map((x) => x.forca)) - Math.max(...a.map((x) => x.forca)))[0];
}
