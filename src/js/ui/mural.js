// Mural: colunas de alturas livres, preservando a proporção de cada desenho, com a ordem do DOM intacta.
import { h, icone, data } from './dom.js';
import { mini, mudar } from './estado.js';
import { nome, nomeCurto } from './grupos.js';
import { porConferir, estiloAberto, confirmarIdeia, porAnalisar } from './analise.js';
import { avisar, avisarErro } from './avisos.js';
import { fila } from './fila.js';

const VAO = 12;

/** Um estilo por extenso e quantos mais há. Com filtro ativo, o que foi pedido vem na frente. */
function resumoDeEstilos(i, pedidos = []) {
  const e = [...i.estilos].sort((a, b) => pedidos.includes(b) - pedidos.includes(a));
  return e.length ? `${nomeCurto('estilos', e[0])}${e.length > 1 ? ` +${e.length - 1}` : ''}` : '';
}

export function descrever(i, pedidos) {
  if (i.titulo) return i.titulo;
  const partes = [resumoDeEstilos(i, pedidos), i.elementos[0] && nome('elementos', i.elementos[0])].filter(Boolean);
  return partes.length ? partes.join(', ') : 'Sem título';
}

export async function favoritar(i) {
  try { await mudar(i.id, (o) => { o.favorita = !o.favorita; }); } catch (e) { avisarErro(e); }
}

export async function confirmarSugestao(i) {
  try {
    await mudar(i.id, (o) => { confirmarIdeia(o); });
    avisar(`${nomeCurto('estilos', i.estilos[0])}: confirmado.`, {
      acao: { texto: 'Desfazer', fn: () => mudar(i.id, (o) => { o.ia = { ...i.ia }; o.estilos = i.estilos; }) },
    });
  } catch (e) { avisarErro(e); }
}

/** Botão coração, com estado. */
export function botaoFavorita(i, classe = '') {
  return h('button', {
    type: 'button', class: `favorita ${classe}`.trim(), 'aria-pressed': String(i.favorita),
    'aria-label': i.favorita ? `Tirar ${descrever(i)} das favoritas` : `Favoritar ${descrever(i)}`,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); favoritar(i); },
  }, icone('coracao', 22));
}

function papel(i, pedidos) {
  // Cartão tipográfico: folha de flash em papel, com a ideia escrita grande.
  const principal = i.titulo || i.notas.split('\n')[0] || 'Sem título';
  const resto = i.titulo ? i.notas : i.notas.split('\n').slice(1).join('\n');
  const maior = Math.max(...principal.split(/\s+/).map((p) => p.length));
  const porte = principal.length > 60 || maior > 13 ? 'longo' : principal.length > 24 || maior > 8 ? 'medio' : 'curto';
  return h('div.papel', { class: porte },
    h('p.papel-titulo', null, principal),
    resto.trim() && h('p.papel-notas', null, resto.trim()),
    (i.partes[0] || i.estilos[0]) && h('p.papel-pe', null, [resumoDeEstilos(i, pedidos), i.partes[0] && nome('partes', i.partes[0])].filter(Boolean).join(' · ')));
}

function rodape(i, simples, pedidos) {
  if (!simples && porConferir(i) && i.estilos[0]) {
    const estilo = nomeCurto('estilos', i.estilos[0]);
    return h('div.cartao-pe.conferir', null,
      h('span.cartao-nome', null, `${estilo}?`),
      h('button', { type: 'button', class: 'confirmar', 'aria-label': `Confirmar que o estilo é ${estilo}`, title: 'Está certo', onclick: () => confirmarSugestao(i) }, icone('certo', 20)));
  }
  const sub = i.titulo ? resumoDeEstilos(i, pedidos) : '';
  return h('div.cartao-pe', null,
    h('span.cartao-nome', null, i.titulo || i.estilos[0] || i.elementos[0] ? descrever(i, pedidos) : porAnalisar(i) ? (fila.fase === 'indisponivel' ? 'Estilo por reconhecer' : 'Reconhecendo…') : estiloAberto(i) ? 'Estilo em aberto' : data(i.criadaEm)),
    sub && h('span.cartao-sub', null, sub));
}

export function cartao(i, { simples = false, pedidos = [] } = {}) {
  const m = i.imagemIds.length ? mini(i.imagemIds[0]) : null;
  const el = h('div.cartao', { dados: { id: i.id }, class: m ? '' : 'texto' });
  const rotulo = descrever(i);
  const dentro = m
    ? h('div.quadro', null, h('img', { src: m.url, alt: rotulo, width: m.largura, height: m.altura, loading: 'lazy', decoding: 'async', draggable: 'false' }))
    : papel(i, pedidos);
  el.append(h('a.cartao-alvo', { href: `#/ideia/${encodeURIComponent(i.id)}`, 'aria-label': m ? rotulo : null }, dentro));
  if (i.imagemIds.length > 1) el.append(h('span.varias', { title: `${i.imagemIds.length} imagens` }, String(i.imagemIds.length)));
  el.append(botaoFavorita(i));
  if (m) el.append(rodape(i, simples, pedidos));
  // Extremos (tatuagem de braço inteiro, faixa) são contidos para não engolir a coluna.
  el.razao = m ? Math.min(2.1, Math.max(0.5, m.altura / m.largura)) : 0;
  return el;
}

const assinatura = (i) => [porAnalisar(i) && fila.fase === 'indisponivel', i.atualizadaEm, i.favorita, i.ia.estado, !!i.ia.sugestoes, i.ia.adiada, i.estilos.join(), i.imagemIds.join(), i.imagemIds[0] && mini(i.imagemIds[0])?.url].join('|');

export function criarMural({ simples = false, rotulo = 'Ideias', larguraAlvo = 220 } = {}) {
  const el = h('div.mural', { role: 'list', 'aria-label': rotulo });
  let cartoes = new Map();
  let ordem = [];
  let larguraAnterior = 0;

  function dispor() {
    const largura = el.clientWidth;
    if (!largura) return;
    larguraAnterior = largura;
    const cols = Math.max(2, Math.floor((largura + VAO) / (larguraAlvo + VAO)));
    const lc = (largura - VAO * (cols - 1)) / cols;
    el.style.setProperty('--coluna', `${lc}px`);
    const nos = ordem.map((id) => cartoes.get(id).el);
    for (const n of nos) {
      n.style.width = `${lc}px`;
      if (n.razao) n.style.setProperty('--altura-img', `${Math.round(lc * n.razao)}px`);
    }
    const alturas = nos.map((n) => n.offsetHeight);
    const pe = new Array(cols).fill(0);
    nos.forEach((n, k) => {
      let c = 0;
      for (let j = 1; j < cols; j++) if (pe[j] < pe[c] - 1) c = j;
      n.style.transform = `translate(${Math.round(c * (lc + VAO))}px, ${pe[c]}px)`;
      pe[c] += alturas[k] + VAO + 4;
    });
    el.style.height = `${Math.max(0, ...pe)}px`;
  }

  /** pedidos: estilos do filtro ativo, para a legenda mostrar por que cada ideia está ali. */
  function mostrar(itens, { pedidos = [] } = {}) {
    const novos = new Map();
    const foco = document.activeElement?.closest?.('.cartao')?.dataset.id;
    const focoFav = document.activeElement?.classList.contains('favorita');
    for (const i of itens) {
      const s = `${assinatura(i)}|${i.estilos.length > 1 ? pedidos : ''}`;
      const antigo = cartoes.get(i.id);
      if (antigo?.s === s) novos.set(i.id, antigo);
      else {
        const c = cartao(i, { simples, pedidos });
        c.setAttribute('role', 'listitem');
        novos.set(i.id, { s, el: c });
      }
    }
    const novaOrdem = itens.map((i) => i.id);
    const mudou = novaOrdem.length !== ordem.length || novaOrdem.some((id, k) => id !== ordem[k] || novos.get(id) !== cartoes.get(id));
    cartoes = novos;
    ordem = novaOrdem;
    if (!mudou) return;
    el.replaceChildren(...ordem.map((id) => cartoes.get(id).el));
    dispor();
    if (foco && cartoes.has(foco)) cartoes.get(foco).el.querySelector(focoFav ? '.favorita' : 'a')?.focus({ preventScroll: true });
  }

  const obs = new ResizeObserver(() => { if (el.clientWidth !== larguraAnterior) dispor(); });
  obs.observe(el);
  document.fonts?.ready.then(dispor);
  return { el, mostrar, dispor, soltar: () => obs.disconnect() };
}
