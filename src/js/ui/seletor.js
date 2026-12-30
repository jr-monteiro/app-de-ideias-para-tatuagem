// Escolha de estilos, temas, elementos, partes etc. em folha, sempre com o mesmo gesto: tocar liga e desliga.
import { h, botao, icone, trocar } from './dom.js';
import { abrirFolha } from './folha.js';
import { GRUPOS, nome } from './grupos.js';
import { normalizar } from '../busca.js';
import { criarSilhueta } from '../silhueta.js';

const casa = (x, t) => !t || [x.nome, ...(x.sinonimos || [])].some((n) => normalizar(n).includes(t));

export function ficha(texto, { ligada = false, contagem = null, sugerida = false, aoTocar, dica = null, desligada = false }) {
  return h('button', { type: 'button', class: `ficha ${sugerida ? 'sugerida' : ''}`.trim(), 'aria-pressed': String(ligada), title: dica, disabled: desligada, onclick: aoTocar },
    h('span', null, texto), contagem != null && h('span.conta', null, String(contagem)));
}

/** Silhueta com troca frente/costas. */
export function painelSilhueta({ selecionadas, contagens = {}, aoAlternar, vistaInicial = 'frente' }) {
  let vista = vistaInicial;
  let atual = { selecionadas, contagens };
  const palco = h('div.silhueta-palco');
  const figuras = {};
  const pintar = () => {
    figuras[vista] ||= criarSilhueta({ vista, ...atual, aoAlternar });
    figuras[vista].atualizar?.(atual);
    trocar(palco, figuras[vista]);
    for (const b of abas.children) b.setAttribute('aria-pressed', String(b.dataset.vista === vista));
  };
  const abas = h('div.segmentos', { role: 'group', 'aria-label': 'Lado do corpo' },
    ['frente', 'costas'].map((v) => h('button', { type: 'button', dados: { vista: v }, onclick: () => { vista = v; pintar(); } }, v === 'frente' ? 'Frente' : 'Costas')));
  const el = h('div.lado-corpo', null, abas, palco);
  pintar();
  return { el, atualizar(n) { atual = { ...atual, ...n }; for (const f of Object.values(figuras)) f.atualizar?.(atual); } };
}

/** Conteúdo de escolha de um grupo, sem folha: usado no filtro lateral, no adicionar e nas folhas. */
export function painelGrupo(grupo, { selecionados, contagens = null, aoMudar, varios = GRUPOS[grupo].varios, comBusca = null, soComUso = false, detalhar = false }) {
  const g = GRUPOS[grupo];
  let sel = [...selecionados];
  let filtro = '';
  let cont = contagens;
  const listaEl = h('div.escolhas');
  const silhueta = grupo === 'partes'
    ? painelSilhueta({ selecionadas: new Set(sel), contagens: cont || {}, aoAlternar: (id) => alternar(id) })
    : null;

  function alternar(id) {
    if (sel.includes(id)) sel = sel.filter((x) => x !== id);
    else sel = varios ? [...sel, id] : [id];
    pintar();
    aoMudar([...sel]);
  }

  function pintar() {
    const foco = document.activeElement?.dataset?.id;
    const t = normalizar(filtro.trim());
    const conhecidos = new Set(g.lista.map((x) => x.id));
    const livres = [...new Set([...sel, ...Object.keys(cont || {})])].filter((id) => !conhecidos.has(id)).map((id) => ({ id, nome: id, livre: true }));
    let itens = [...g.lista, ...livres].filter((x) => casa(x, t));
    if (soComUso && cont) itens = itens.filter((x) => cont[x.id] || sel.includes(x.id));
    const fazer = (x) => {
      const f = detalhar && x.comoReconhecer
        ? h('button', { type: 'button', class: 'linha-estilo', 'aria-pressed': String(sel.includes(x.id)), onclick: () => alternar(x.id) },
          h('span.linha-texto', null, h('strong', null, x.nome), h('span', null, x.comoReconhecer)), icone('certo', 22))
        : ficha(x.nome, { ligada: sel.includes(x.id), contagem: cont ? cont[x.id] || 0 : null, dica: x.descricao || null, aoTocar: () => alternar(x.id) });
      f.dataset.id = x.id;
      return f;
    };
    const novo = g.livre && comBusca && t && !itens.some((x) => normalizar(x.nome) === t);
    const nos = [];
    if (grupo === 'partes') {
      const porGrupo = new Map();
      for (const x of itens) { const k = x.grupo || 'Outras'; if (!porGrupo.has(k)) porGrupo.set(k, []); porGrupo.get(k).push(x); }
      for (const [k, xs] of porGrupo) nos.push(h('div.subgrupo', null, h('h3', null, k), h('div.fichas', null, xs.map(fazer))));
    } else if (itens.length) nos.push(h('div', { class: detalhar ? 'linhas' : 'fichas' }, itens.map(fazer)));
    if (novo) nos.push(botao(`Usar “${filtro.trim()}”`, { icone: 'mais', aoTocar: () => { const v = filtro.trim(); limparBusca(); alternar(v); } }));
    if (!itens.length && !novo) nos.push(h('p.vazio-curto', null, soComUso && !t ? 'Nenhuma ideia marcada ainda.' : 'Nada com esse nome.'));
    trocar(listaEl, nos);
    if (foco) [...listaEl.querySelectorAll('[data-id]')].find((b) => b.dataset.id === foco)?.focus({ preventScroll: true });
    silhueta?.atualizar({ selecionadas: new Set(sel), contagens: cont || {} });
  }

  const campo = comBusca && h('div.campo-busca', null, icone('buscar', 20),
    h('input', { type: 'search', placeholder: comBusca, 'aria-label': comBusca, autocomplete: 'off', oninput: (e) => { filtro = e.target.value; pintar(); } }));
  const limparBusca = () => { filtro = ''; if (campo) campo.querySelector('input').value = ''; };
  const el = h('div.painel-grupo', null, silhueta?.el, campo, listaEl);
  pintar();
  return { el, atualizar({ selecionados: s, contagens: c }) { if (s) sel = [...s]; if (c) cont = c; pintar(); } };
}

const AJUDA_BUSCA = { estilos: 'Procurar estilo', elementos: 'Procurar ou escrever um elemento', partes: 'Procurar parte do corpo', temas: null };

export function abrirSeletor(grupo, { selecionados, contagens = null, aoMudar, titulo = GRUPOS[grupo].plural, fecharAoEscolher = !GRUPOS[grupo].varios, varios }) {
  const f = abrirFolha({
    titulo,
    classe: grupo === 'partes' ? 'alta' : '',
    conteudo: (fechar) => painelGrupo(grupo, {
      selecionados, contagens, varios, comBusca: AJUDA_BUSCA[grupo], detalhar: grupo === 'estilos' && !contagens,
      aoMudar: (v) => { aoMudar(v); if (fecharAoEscolher && v.length) fechar(); },
    }).el,
    rodape: (fechar) => botao(contagens ? 'Ver resultados' : 'Pronto', { tipo: 'primario', aoTocar: () => fechar() }),
  });
  return f;
}

/** Folha para marcar em quais coleções a ideia está, criando na hora. */
export function abrirColecoes({ selecionadas, colecoes, aoMudar, aoCriar }) {
  let sel = [...selecionadas];
  let todas = [...colecoes];
  const lista = h('div.fichas');
  const pintar = () => trocar(lista, todas.length
    ? todas.map((c) => ficha(c.nome, { ligada: sel.includes(c.id), aoTocar: () => { sel = sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id]; pintar(); aoMudar([...sel]); } }))
    : h('p.vazio-curto', null, 'Você ainda não tem coleções. Dê um nome à primeira: “Braço fechado”, “Com a Ana”, “Pequenas”.'));
  pintar();
  return abrirFolha({
    titulo: 'Coleções',
    conteudo: h('div', null, lista, h('form.linha-form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const campo = e.target.elements.nome;
        const v = campo.value.trim();
        if (!v) return;
        const c = await aoCriar(v);
        if (!c) return;
        campo.value = '';
        if (!todas.some((x) => x.id === c.id)) todas = [...todas, c];
        if (!sel.includes(c.id)) sel = [...sel, c.id];
        pintar();
        aoMudar([...sel]);
      },
    }, h('input', { type: 'text', name: 'nome', maxLength: 60, placeholder: 'Nova coleção', 'aria-label': 'Nome da nova coleção', autocomplete: 'off' }), h('button.botao', { type: 'submit' }, 'Criar'))),
    rodape: (fechar) => botao('Pronto', { tipo: 'primario', aoTocar: () => fechar() }),
  });
}

