// Meu Flash: casca do app, rotas e ligação entre banco, fila de reconhecimento e telas.
import * as ia from './ia.js';
import { temPesados, obterPesado, manterPesados } from './modelo.js';
import { h, icone, trocar, movimentoReduzido } from './ui/dom.js';
import { iniciarNav, ir, voltar } from './ui/nav.js';
import { iniciarEstado, ideia } from './ui/estado.js';
import { limparImagensSoltas, verificarBanco } from './db.js';
import { recuperarTexto } from './ui/diario.js';
import { iniciarFila } from './ui/fila.js';
import { avisar, varrerAvisos } from './ui/avisos.js';
import { simbolo } from './ui/simbolo.js';
import { telaIdeias } from './ui/ideias.js';
import { telaDetalhe } from './ui/detalhe.js';
import { telaBuscar } from './ui/buscar.js';
import { telaAdicionar, ligarEntradasGlobais, receberCompartilhado } from './ui/adicionar.js';
import { telaDecidir } from './ui/decidir.js';
import { telaAjustes } from './ui/ajustes.js';
import { telaMeuCorpo, abrirSimulador } from './ui/simulador.js';

const ABAS = [
  ['ideias', 'Ideias', 'ideias'],
  ['buscar', 'Buscar', 'buscar'],
  ['adicionar', 'Adicionar', 'mais'],
  ['corpo', 'Meu corpo', 'corpo'],
  ['ajustes', 'Ajustes', 'ajustes'],
];

const palco = document.getElementById('app');
const tela = h('main', { id: 'tela' });
const nav = h('nav.abas', { 'aria-label': 'Principal' },
  h('div.abas-marca', { 'aria-hidden': 'true' }, simbolo({ tamanho: 40 })),
  ABAS.map(([rota, texto, ic]) => h('a', { href: `#/${rota}`, class: rota === 'adicionar' ? 'aba central' : 'aba', dados: { rota } }, icone(ic, rota === 'adicionar' ? 28 : 24), h('span', null, texto))));

/** Tela de um módulo assíncrono de outro dono: monta, e desmonta mesmo se ainda estiver abrindo. */
function hospedar(raiz, montar) {
  const caixa = h('div.hospede');
  raiz.append(caixa);
  let saiu = false;
  let ctrl = null;
  Promise.resolve().then(() => montar(caixa)).then((c) => { ctrl = c; if (saiu) c?.destruir?.(); }).catch((e) => {
    console.error(e);
    if (!saiu) trocar(caixa, h('div.fim', null, h('h2', null, 'Esta tela não abriu'), h('p', null, e?.name === 'ErroApp' ? e.message : 'Feche o app, abra de novo e tente outra vez. Suas ideias continuam guardadas.'), h('a.botao', { href: '#/ideias' }, 'Voltar às ideias')));
  });
  return () => { saiu = true; ctrl?.destruir?.(); caixa.replaceChildren(); };
}

const paramsSimular = ({ fotoCorpoId, ideiaId, imagemId, simulacaoId }) => new URLSearchParams(Object.entries({ foto: fotoCorpoId, ideia: ideiaId, imagem: imagemId, sim: simulacaoId }).filter(([, v]) => v)).toString();

const TELAS = {
  ideias: { titulo: 'Ideias', aba: 'ideias', montar: telaIdeias },
  buscar: { titulo: 'Buscar', aba: 'buscar', montar: telaBuscar },
  adicionar: { titulo: 'Adicionar', aba: 'adicionar', montar: telaAdicionar },
  corpo: { titulo: 'Meu corpo', aba: 'corpo', montar: (raiz) => hospedar(raiz, (c) => telaMeuCorpo(c, { aoAbrir: (alvo) => ir(`/simular?${paramsSimular(alvo || {})}`) })) },
  ajustes: { titulo: 'Ajustes', aba: 'ajustes', montar: telaAjustes },
  ideia: { titulo: 'Ideia', aba: 'ideias', montar: telaDetalhe },
  decidir: { titulo: 'Me ajuda a decidir', aba: 'ideias', montar: telaDecidir },
  simular: { titulo: 'Simular', aba: 'corpo', cheia: true, montar: (raiz, { q }) => hospedar(raiz, (c) => abrirSimulador(c, { fotoCorpoId: q.get('foto') || undefined, ideiaId: q.get('ideia') || undefined, imagemId: q.get('imagem') || undefined, simulacaoId: q.get('sim') || undefined, aoFechar: () => voltar('/corpo') })) },
};

let desmontar = null;
let rotaAnterior = null;
let troca = 0;

function montarTela(rota, { rolagem, tipo }) {
  const t = TELAS[rota.nome] || TELAS.ideias;
  varrerAvisos();
  try { desmontar?.(); } catch (e) { console.error(e); }
  desmontar = null;
  tela.replaceChildren();
  tela.dataset.tela = rota.nome;
  document.body.classList.toggle('tela-cheia', !!t.cheia);
  const raiz = h('div.tela');
  tela.append(raiz);
  desmontar = t.montar(raiz, rota) || null;
  document.title = `${t.titulo} · Meu Flash`;
  for (const a of nav.querySelectorAll('.aba')) {
    if (a.dataset.rota === t.aba) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  scrollTo(0, rolagem);
  if (tipo !== 'inicio') raiz.querySelector('h1')?.focus({ preventScroll: true });
}

/** O desenho cresce do mural até o detalhe, e volta: a única transição de tela do app. */
function aoTrocarRota(rota, info) {
  const minha = ++troca;
  const de = rotaAnterior;
  rotaAnterior = rota;
  const id = rota.nome === 'ideia' ? rota.id : de?.nome === 'ideia' ? de.id : null;
  const alvo = () => (id ? tela.querySelector(tela.dataset.tela === 'ideia' ? '.visor-imagem img' : `.cartao[data-id="${CSS.escape(id)}"] img`) : null);
  const saindo = info.tipo !== 'inicio' && document.startViewTransition && !movimentoReduzido() && ideia(id) && !document.hidden ? alvo() : null;
  if (!saindo) { montarTela(rota, info); return; }
  saindo.style.viewTransitionName = 'desenho';
  const vt = document.startViewTransition(() => {
    if (minha !== troca) return; // outra troca de tela passou na frente
    montarTela(rota, info);
    const chegando = alvo();
    if (chegando) {
      chegando.style.viewTransitionName = 'desenho';
      vt.finished.finally(() => { chegando.style.viewTransitionName = ''; });
    }
  });
  vt.ready.catch(() => {});
}

function telaDeErro(e) {
  trocar(palco, h('main.falha', null, simbolo({ tamanho: 72 }), h('h1', null, 'O Meu Flash não conseguiu abrir'),
    h('p', null, e?.name === 'ErroApp' ? e.message : 'Algo impediu o app de iniciar. Feche e abra de novo.'),
    h('button.botao.primario', { type: 'button', onclick: () => location.reload() }, 'Tentar de novo')));
}

// ---------------------------------------------------------------- service worker (só na PWA)

function registrarServico() {
  if (typeof __PWA__ === 'undefined' || !__PWA__ || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  let recarregar = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregar) location.reload(); });
  const oferecer = (sw) => avisar('Há uma versão nova do Meu Flash.', {
    duracao: Infinity, acao: { texto: 'Atualizar', fn: () => { recarregar = true; sw.postMessage('assumir'); } },
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (!reg) return;
    if (reg.waiting && navigator.serviceWorker.controller) oferecer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const novo = reg.installing;
      novo?.addEventListener('statechange', () => { if (novo.state === 'installed' && navigator.serviceWorker.controller) oferecer(novo); });
    });
  }).catch((e) => console.warn('Sem service worker', e));
}

// ---------------------------------------------------------------- arquivo único: modelo embutido

function configurarEmbutidos() {
  const abrir = (id) => async () => {
    const no = document.getElementById(id);
    if (!no) throw new Error(`Falta ${id} no arquivo`);
    const r = fluxoDeBase64(no.textContent);
    return new Response(r.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  };
  if (document.getElementById('dados-modelo')) ia.configurar({ modelo: abrir('dados-modelo'), wasm: abrir('dados-wasm') });
  else if (temPesados()) {
    ia.configurar({ modelo: (avisar) => obterPesado('modelo/visao.onnx', avisar), wasm: (avisar) => obterPesado('modelo/ort-wasm-simd-threaded.wasm', avisar) });
    manterPesados();
  }
}

/** Base64 em pedaços, para não dobrar dezenas de MB na memória de uma vez. */
function fluxoDeBase64(t) {
  const texto = t.trim();
  const passo = 4 * 262144;
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i >= texto.length) { c.close(); return; }
      const b = atob(texto.slice(i, i + passo));
      const u = new Uint8Array(b.length);
      for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k);
      i += passo;
      c.enqueue(u);
    },
  });
}

// ---------------------------------------------------------------- início

async function iniciar() {
  configurarEmbutidos();
  try { await verificarBanco(); await recuperarTexto().catch((e) => console.warn(e)); await iniciarEstado(); } catch (e) { telaDeErro(e); return; }
  // Imagens que sobraram de uma exclusão ou importação interrompida. Antes de qualquer toque, para nunca disputar com o uso.
  limparImagensSoltas().catch((e) => console.warn(e));
  const esperando = await receberCompartilhado();
  trocar(palco, h('a.pular', { href: '#tela', onclick: (e) => { e.preventDefault(); tela.querySelector('h1')?.focus(); } }, 'Ir para o conteúdo'), nav, tela);
  ligarEntradasGlobais();
  iniciarNav(aoTrocarRota);
  iniciarFila(({ alta, duvida }) => {
    // Em Ideias o próprio mural já mostra o resultado; em Adicionar e Decidir o aviso só atrapalharia.
    if (['ideias', 'decidir', 'adicionar', 'simular'].includes(tela.dataset.tela)) return;
    const partes = [alta && `${alta} com estilo reconhecido`, duvida && `${duvida} em dúvida`].filter(Boolean);
    if (partes.length) avisar(`Terminei: ${partes.join(', ')}.`, duvida ? { acao: { texto: 'Me ajuda a decidir', fn: () => ir('/decidir') } } : {});
  });
  registrarServico();
  if (esperando && tela.dataset.tela !== 'adicionar') {
    avisar(esperando === 1 ? 'Uma imagem ainda não foi guardada.' : `${esperando} imagens ainda não foram guardadas.`, { duracao: 12000, acao: { texto: 'Ver', fn: () => ir('/adicionar') } });
  }
}

addEventListener('unhandledrejection', (e) => console.error('Falha não tratada', e.reason));
iniciar();

