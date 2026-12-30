// Construção de DOM. Todo texto entra como nó de texto: nada aqui interpreta HTML vindo de dados.

export function h(seletor, props, ...filhos) {
  const [tag, ...classes] = seletor.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) {
    filhos.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = [el.className, v].filter(Boolean).join(' ');
    else if (k === 'dados') Object.assign(el.dataset, v);
    else if (k === 'estilo') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !/^(list|form|role|aria|draggable)/.test(k) && k !== 'type') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  juntar(el, filhos);
  return el;
}

export function juntar(el, filhos) {
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false || f === '') continue;
    el.append(f.nodeType ? f : document.createTextNode(String(f)));
  }
  return el;
}

export function trocar(el, ...filhos) {
  el.replaceChildren();
  return juntar(el, filhos);
}

const SVG = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...filhos) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...filhos.flat().filter(Boolean));
  return el;
}

// Traço único, 24x24, 1.75 de espessura: mesma mão em todos.
const TRACOS = {
  ideias: 'M4 4h7v10H4zM13 4h7v6h-7zM4 16h7v4H4zM13 12h7v8h-7z',
  buscar: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3 20.5 20.5',
  corpo: 'M12 3.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM8.5 21v-6.5L6 15.5V13c0-1.8 1.200-2.8 3-2.800h6c1.8 0 3 1 3 2.8v2.5l-2.500-1V21M12 15.5V21',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
  mais: 'M12 4.5v15M4.5 12h15',
  voltar: 'M14.5 5 7.5 12l7 7',
  fechar: 'M6 6l12 12M18 6 6 18',
  coracao: 'M12 20C7 16.3 3.5 13.2 3.5 9.2 3.5 6.5 5.5 4.5 8 4.5c1.7 0 3.1.9 4 2.4.9-1.5 2.3-2.4 4-2.4 2.5 0 4.5 2 4.5 4.7 0 4-3.5 7.1-8.5 10.8z',
  certo: 'M5 12.5 10 17.5 19.5 7',
  camera: 'M4 7.5h3.5L9 5h6l1.5 2.5H20V19H4zM12 9.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z',
  galeria: 'M4 5h16v14H4zM4 15.5l4.5-4.5 4.5 4.5 2.5-2.5 4.5 4.5M15.5 8.5v.01',
  colar: 'M8 5H5.5v15h13V5H16M8 3.5h8v3.5H8zM9 12h6M9 15.5h4',
  lapis: 'M4.5 19.5l1-4.2L15.8 5l3.2 3.2L8.7 18.5zM13.5 7.3l3.2 3.2',
  lixo: 'M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10.3 10.5l.3 6M13.7 10.5l-.3 6',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.2-1.2',
  pasta: 'M3.5 6h6l2 2.5h9V19h-17z',
  baixar: 'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15',
  subir: 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 19.5h15',
  seta: 'M9.5 5l7 7-7 7',
  abaixo: 'M5 9.5l7 7 7-7',
  filtro: 'M4 6h16M7 12h10M10 18h4',
  relogio: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.3l2.8 1.7',
  duvida: 'M9 9.2C9 7.3 10.3 6 12.1 6S15 7.2 15 8.9c0 2.4-2.9 2.6-2.9 5M12 17.5v.01',
  aviso: 'M12 4.5 21 19.5H3zM12 10v4.5M12 17v.01',
  estrelaAgulha: 'M12 3v18M3 12h18',
  refazer: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4',
  capa: 'M12 4l2.3 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.8 2.7 1.1-5.4-4-3.7 5.4-.6z',
};

export function icone(nome, tamanho = 24) {
  const svg = s('svg', { viewBox: '0 0 24 24', width: tamanho, height: tamanho, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icone icone-${nome}` });
  svg.append(s('path', { d: TRACOS[nome] || '' }));
  return svg;
}

/** Botão com ícone; sem texto visível exige rótulo acessível. */
export function botao(texto, { icone: ic, tipo = '', rotulo, aoTocar, ...resto } = {}) {
  return h('button', { type: 'button', class: `botao ${tipo}`.trim(), 'aria-label': rotulo, title: texto ? null : rotulo, onclick: aoTocar, ...resto },
    ic && icone(ic, 20), texto && h('span', null, texto));
}

export const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

export const data = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function tamanhoLegivel(b) {
  if (!Number.isFinite(b)) return '';
  const un = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (b >= 1000 && i < 3) { b /= 1000; i++; }
  return `${b.toLocaleString('pt-BR', { maximumFractionDigits: b < 10 && i > 1 ? 1 : 0 })} ${un[i]}`;
}

export function atrasar(fn, ms) {
  let t = null;
  let args;
  const adiada = (...a) => { args = a; clearTimeout(t); t = setTimeout(() => { t = null; fn(...args); }, ms); };
  adiada.agora = () => { if (!t) return undefined; clearTimeout(t); t = null; return fn(...args); };
  return adiada;
}

/** fn() quando o app vai para segundo plano, recarrega ou fecha. Devolve o cancelamento. */
export function aoSairDoApp(fn) {
  const some = () => { if (document.visibilityState === 'hidden') fn(); };
  addEventListener('pagehide', fn);
  document.addEventListener('visibilitychange', some);
  return () => { removeEventListener('pagehide', fn); document.removeEventListener('visibilitychange', some); };
}

let serie = 0;
export const idUnico = (p) => `${p}-${++serie}`;

export const movimentoReduzido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
