// Folhas e diálogos sobre <dialog>: foco preso e devolvido pelo navegador, voltar do celular fecha.
import { h, botao, trocar, idUnico } from './dom.js';
import { empilhar } from './nav.js';

/** conteudo: nó ou função(fechar) -> nó. Devolve { el, corpo, fechar, fechada }. */
export function abrirFolha({ titulo, conteudo, rodape, classe = '', aoFechar, semCabecalho = false }) {
  const idTitulo = idUnico('folha');
  const origem = document.activeElement;
  let resolver;
  const fechada = new Promise((ok) => { resolver = ok; });
  let aberta = true;

  const el = h('dialog', { class: `folha ${classe}`.trim(), 'aria-labelledby': idTitulo });
  const recolher = () => {
    if (!aberta) return false;
    aberta = false;
    if (el.open) el.close();
    el.remove();
    if (origem?.isConnected) origem.focus({ preventScroll: true });
    return true;
  };
  const concluir = (v) => { aoFechar?.(v); resolver(v); };
  // Voltar do celular: o histórico já andou. Fechar pela interface: some na hora, mas quem espera
  // só é avisado depois que o histórico assentar, para poder abrir outra folha ou trocar de tela.
  const soltar = empilhar(() => { if (recolher()) concluir(undefined); });
  const fechar = async (v) => {
    if (!recolher()) return;
    await soltar();
    concluir(v);
  };
  const corpo = h('div.folha-corpo');
  juntarConteudo(corpo, conteudo, fechar);
  el.append(h('div.folha-caixa', null,
    h('header', { class: semCabecalho ? 'folha-topo so-leitor' : 'folha-topo' },
      h('h2', { id: idTitulo, tabIndex: -1 }, titulo),
      !semCabecalho && botao('', { icone: 'fechar', tipo: 'so-icone', rotulo: 'Fechar', aoTocar: () => fechar() })),
    corpo,
    rodape && h('footer.folha-pe', null, typeof rodape === 'function' ? rodape(fechar) : rodape)));
  el.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  el.addEventListener('close', () => { if (aberta) fechar(); });
  let desceuFora = false;
  el.addEventListener('pointerdown', (e) => { desceuFora = e.target === el; });
  el.addEventListener('click', (e) => { if (e.target === el && desceuFora) fechar(); });
  document.body.append(el);
  el.showModal();
  if (!el.querySelector('[autofocus]')) el.querySelector('h2').focus();
  return { el, corpo, fechar, fechada };
}

function juntarConteudo(corpo, conteudo, fechar) {
  const c = typeof conteudo === 'function' ? conteudo(fechar) : conteudo;
  if (c) trocar(corpo, c);
}

/** Pergunta com duas saídas. exigir: palavra que precisa ser digitada para liberar a ação. */
export async function confirmar({ titulo, texto, acao, cancelar = 'Cancelar', exigir = null }) {
  const id = idUnico('campo');
  const f = abrirFolha({
    titulo,
    classe: 'dialogo',
    conteudo: (fechar) => {
      const ok = botao(acao, { tipo: 'primario', aoTocar: () => fechar(true), disabled: !!exigir });
      const campo = exigir && h('input', {
        id, type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false,
        oninput: (e) => { ok.disabled = e.target.value.trim().toUpperCase() !== exigir; },
        onkeydown: (e) => { if (e.key === 'Enter' && !ok.disabled) fechar(true); },
      });
      return h('div.dialogo-miolo', null,
        [].concat(texto).map((t) => h('p', null, t)),
        exigir && h('div.campo', null, h('label', { htmlFor: id }, `Para confirmar, digite ${exigir}`), campo),
        h('div.acoes', null, botao(cancelar, { aoTocar: () => fechar(false) }), ok));
    },
  });
  return !!(await f.fechada);
}

export async function pedirTexto({ titulo, rotulo, valor = '', acao = 'Salvar', maximo = 60 }) {
  const id = idUnico('campo');
  const f = abrirFolha({
    titulo,
    classe: 'dialogo',
    conteudo: (fechar) => h('form.dialogo-miolo', {
      onsubmit: (e) => { e.preventDefault(); const v = e.target.elements[0].value.trim(); if (v) fechar(v); },
    },
    h('div.campo', null, h('label', { htmlFor: id }, rotulo), h('input', { id, type: 'text', value: valor, maxLength: maximo, autofocus: true, autocomplete: 'off', required: true })),
    h('div.acoes', null, botao('Cancelar', { aoTocar: () => fechar(null) }), h('button.botao.primario', { type: 'submit' }, acao))),
  });
  return (await f.fechada) || null;
}
