// Avisos curtos no pé da tela, com uma ação opcional (desfazer, tentar de novo).
import { h, botao } from './dom.js';

let regiao = null;

function obterRegiao() {
  if (!regiao) {
    regiao = h('div.avisos', { role: 'status', 'aria-live': 'polite' });
    if ('popover' in regiao) regiao.setAttribute('popover', 'manual');
    document.body.append(regiao);
  }
  return regiao;
}

/** Reabrir recoloca a região acima de um diálogo aberto depois dela. */
function trazerParaFrente() {
  try { if (regiao.matches(':popover-open')) regiao.hidePopover(); regiao.showPopover(); } catch { /* sem popover: fica no fluxo fixo */ }
}

export function avisar(texto, { acao = null, duracao = acao ? 7000 : 4000, tipo = '', aoExpirar } = {}) {
  const r = obterRegiao();
  // Um aviso por vez; só o que ainda pode ser desfeito divide a tela com o novo.
  for (const a of [...r.children]) if (!a.importante || r.children.length > 1) a.encerrar(true);
  let vivo = true;
  let t;
  const encerrar = (expirou) => {
    if (!vivo) return;
    vivo = false;
    clearTimeout(t);
    el.remove();
    if (!r.children.length) try { r.hidePopover(); } catch { /* ok */ }
    if (expirou) aoExpirar?.();
  };
  const el = h('div.aviso', { class: tipo },
    h('p', null, texto),
    acao && botao(acao.texto, { tipo: 'texto', aoTocar: () => { encerrar(false); acao.fn(); } }),
    (duracao === Infinity || tipo === 'erro') && botao('', { icone: 'fechar', tipo: 'so-icone', rotulo: 'Dispensar aviso', aoTocar: () => encerrar(true) }));
  el.encerrar = encerrar;
  el.importante = !!aoExpirar || duracao === Infinity;
  el.nascido = Date.now();
  const contar = () => { if (duracao !== Infinity) t = setTimeout(() => encerrar(true), duracao); };
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') clearTimeout(t); });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { clearTimeout(t); contar(); } });
  el.addEventListener('focusin', () => clearTimeout(t));
  el.addEventListener('focusout', () => { clearTimeout(t); contar(); });
  r.append(el);
  trazerParaFrente();
  contar();
  return { fechar: () => encerrar(false) };
}

/** Ao trocar de tela, saem os avisos que já cumpriram o papel. */
export function varrerAvisos() {
  for (const a of [...(regiao?.children || [])]) if (!a.importante && Date.now() - a.nascido > 1500) a.encerrar(true);
}

export function avisarErro(e, acao = null) {
  console.error(e);
  const texto = e?.name === 'ErroApp' ? e.message : 'Algo não funcionou como devia. Tente de novo; se repetir, feche e abra o app.';
  return avisar(texto, { tipo: 'erro', duracao: 12000, acao });
}
