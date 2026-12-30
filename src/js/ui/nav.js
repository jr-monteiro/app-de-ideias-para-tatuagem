// Navegação por hash com histórico. O botão voltar do celular fecha primeiro as folhas abertas, depois as telas.

let profundidade = 0;
let aoTrocar = () => {};
let hashAtual = '';
const pilha = []; // folhas abertas: { n, aoVoltar }
const esperas = []; // voltas pedidas por nós, que não são gesto do usuário
const rolagens = new Map();

function gravar(modo, estado, url) {
  // Em file:// e em visualizadores embutidos alguns navegadores recusam mexer no histórico; o app segue sem ele.
  try {
    if (url === undefined) history[modo](estado, '');
    else history[modo](estado, '', url);
    return true;
  } catch {
    if (url) location.hash = url.slice(1);
    return false;
  }
}

export function rotaAtual() {
  const [caminho, busca = ''] = location.hash.replace(/^#/, '').split('?');
  const partes = caminho.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  return { nome: partes[0] || 'ideias', id: partes[1] || null, q: new URLSearchParams(busca) };
}

export function iniciarNav(fn) {
  aoTrocar = fn;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  profundidade = history.state?.n || 0;
  hashAtual = location.hash;
  gravar('replaceState', { n: profundidade }, location.hash || '#/ideias');
  hashAtual = location.hash;
  addEventListener('popstate', aoVoltar);
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#/"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    ir(a.getAttribute('href').slice(1));
  });
  aoTrocar(rotaAtual(), { rolagem: 0, tipo: 'inicio' });
}

function aoVoltar(e) {
  const n = e.state?.n;
  if (esperas.length) {
    profundidade = n ?? profundidade;
    esperas.shift()();
    return;
  }
  if (n == null) {
    // Endereço digitado à mão: vira uma entrada comum.
    profundidade += 1;
    gravar('replaceState', { n: profundidade });
  } else {
    const avancou = n > profundidade;
    profundidade = n;
    if (avancou && e.state.folha) { history.back(); return; }
  }
  while (pilha.length && pilha[pilha.length - 1].n > profundidade) pilha.pop().aoVoltar();
  if (location.hash === hashAtual) return;
  hashAtual = location.hash;
  aoTrocar(rotaAtual(), { rolagem: rolagens.get(profundidade) || 0, tipo: 'volta' });
}

let assentando = Promise.resolve();
function voltarEsperando(k) {
  assentando = new Promise((ok) => {
    let feito = false;
    const fim = () => { if (!feito) { feito = true; ok(); } };
    esperas.push(fim);
    history.go(-k);
    // Sem histórico (visualizador embutido) o evento não vem.
    setTimeout(() => {
      const i = esperas.indexOf(fim);
      if (i >= 0) esperas.splice(i, 1);
      fim();
    }, 500);
  });
  return assentando;
}

/** Registra uma folha aberta. Devolve soltar(), que a retira do histórico quando é fechada pela própria interface. */
export function empilhar(aoVoltarFn) {
  profundidade += 1;
  const item = { n: profundidade, aoVoltar: aoVoltarFn };
  const noHistorico = gravar('pushState', { n: profundidade, folha: true });
  if (noHistorico) pilha.push(item);
  return async () => {
    const i = pilha.indexOf(item);
    if (i < 0) return;
    const k = pilha.length - i;
    const acima = pilha.splice(i);
    for (const f of acima.slice(1).reverse()) f.aoVoltar();
    await voltarEsperando(k);
  };
}

export async function ir(rota, { substituir = false } = {}) {
  await assentando;
  if (pilha.length) {
    const k = pilha.length;
    for (const f of pilha.splice(0).reverse()) f.aoVoltar();
    await voltarEsperando(k);
  }
  const url = `#${rota}`;
  if (url === location.hash && !substituir) { scrollTo({ top: 0, behavior: 'auto' }); return; }
  if (substituir) gravar('replaceState', { n: profundidade }, url);
  else {
    rolagens.set(profundidade, scrollY);
    profundidade += 1;
    gravar('pushState', { n: profundidade }, url);
  }
  hashAtual = location.hash;
  aoTrocar(rotaAtual(), { rolagem: 0, tipo: 'ida' });
}

/** Troca só os parâmetros do endereço, sem redesenhar a tela. */
export function anotarRota(rota) {
  gravar('replaceState', { n: profundidade }, `#${rota}`);
  hashAtual = location.hash;
}

export function voltar(alternativa = '/ideias') {
  if (profundidade > 0) history.back();
  else ir(alternativa, { substituir: true });
}
