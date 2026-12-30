// Buscar: caixa que entende frases, filtros com contagem e a silhueta do corpo.
import * as db from '../db.js';
import { buscar, sugerirTermos, interpretar } from '../busca.js';
import { h, botao, icone, trocar, plural, idUnico, atrasar } from './dom.js';
import { estado, ouvir, colecao, mini } from './estado.js';
import { GRUPOS, nomeCurto, valores } from './grupos.js';
import { painelGrupo, abrirSeletor, ficha } from './seletor.js';
import { criarMural } from './mural.js';
import { abrirFolha } from './folha.js';

const ORDEM_GRUPOS = ['partes', 'estilos', 'temas', 'elementos', 'cores', 'tamanhos', 'situacoes'];
const ORDENS = [['relevancia', 'Mais relevantes'], ['recentes', 'Mais recentes'], ['antigas', 'Mais antigas'], ['titulo', 'Título, de A a Z']];
const semFiltros = () => ({ estilos: [], temas: [], elementos: [], cores: [], partes: [], tamanhos: [], situacoes: [], colecao: null, favoritas: false });

// Fica fora da tela: abrir uma ideia e voltar mantém a busca.
const consulta = { texto: '', filtros: semFiltros(), ordem: 'relevancia' };

/** Une o que veio da frase digitada aos filtros marcados. */
export function unirFiltros(base, extra = {}) {
  const r = { ...base };
  for (const g of ORDEM_GRUPOS) if (extra[g]?.length) r[g] = [...new Set([...base[g], ...extra[g]])];
  if (extra.colecao) r.colecao = extra.colecao;
  if (extra.favoritas) r.favoritas = true;
  return r;
}
const algumFiltro = (f) => ORDEM_GRUPOS.some((g) => f[g].length) || !!f.colecao || f.favoritas;

export function telaBuscar(raiz) {
  const idLista = idUnico('sugestoes');
  const campo = h('input', {
    type: 'search', value: consulta.texto, placeholder: 'Caveira old school no antebraço', autocomplete: 'off', enterKeyHint: 'search',
    'aria-label': 'Buscar ideias', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': idLista, 'aria-autocomplete': 'list',
  });
  const listaSug = h('ul.sugestoes', { id: idLista, role: 'listbox', 'aria-label': 'Sugestões', hidden: true });
  const caixa = h('form.caixa-busca', { role: 'search', onsubmit: (e) => { e.preventDefault(); if (consulta.texto.trim()) lembrar(consulta.texto.trim()); fecharSug(); campo.blur(); } }, icone('buscar', 22), campo, listaSug);
  const ativos = h('div.ativos', { role: 'group', 'aria-label': 'Filtros ativos' });
  const grupos = h('div.botoes-grupo', { role: 'group', 'aria-label': 'Filtrar por' });
  const lateral = h('aside.filtros', { 'aria-label': 'Filtros' });
  const resumo = h('div.resumo');
  const oferta = h('div');
  const explorar = h('div.explorar');
  const mural = criarMural({ rotulo: 'Resultados', simples: true });
  const largo = matchMedia('(min-width: 1000px)');
  const paineis = {};
  let sugestoes = [];
  let marcada = -1;
  let recentes = [];

  // ---------- consulta
  // O texto busca em tudo, inclusive título e notas; a leitura da frase só oferece filtros.
  const executar = () => buscar(estado.ideias, { ...consulta.filtros, texto: consulta.texto.trim(), ordem: consulta.ordem });

  function ofertaDe(t) {
    if (!t) return null;
    const lido = interpretar(t);
    const nomes = ORDEM_GRUPOS.flatMap((g) => (lido.filtros[g] || []).filter((id) => !consulta.filtros[g].includes(id)).map((id) => nomeCurto(g, id)));
    return nomes.length ? { nomes: [...new Set(nomes)], aplicar() {
      lembrar(t);
      consulta.filtros = unirFiltros(consulta.filtros, lido.filtros);
      consulta.texto = (lido.resto || '').trim();
      campo.value = consulta.texto;
      fecharSug();
      pintar();
    } } : null;
  }
  function pintarOferta() {
    const o = ofertaDe(consulta.texto.trim());
    trocar(oferta, o && h('button', { type: 'button', class: 'oferta', onclick: o.aplicar }, icone('filtro', 18), h('span', null, 'Filtrar por ', h('strong', null, o.nomes.join(' + ')))));
  }

  function lembrar(t) {
    recentes = [t, ...recentes.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    db.ajustes.salvar('buscasRecentes', recentes).catch(() => {});
  }

  function alterar(fn) { fn(consulta.filtros); pintar(); }

  // ---------- sugestões
  function fecharSug() { listaSug.hidden = true; marcada = -1; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); }
  function usarSugestao(s) {
    if (s.aplicar) { s.aplicar(); return; }
    const g = GRUPOS[s.tipo] ? s.tipo : null;
    if (g) consulta.filtros = unirFiltros(consulta.filtros, { [g]: [s.id] });
    else if (s.tipo === 'colecoes') consulta.filtros.colecao = s.id;
    // Tira da frase só o trecho que virou filtro ("caveira old sch" vira "caveira").
    const palavras = consulta.texto.trim().split(/\s+/);
    let corte = 0;
    while (corte < palavras.length - 1 && !sugerirTermos(palavras.slice(corte).join(' '), estado.ideias).some((x) => x.tipo === s.tipo && x.id === s.id)) corte += 1;
    const resto = g ? palavras.slice(0, corte).join(' ') : s.nome;
    consulta.texto = resto;
    campo.value = consulta.texto;
    lembrar(s.nome);
    fecharSug();
    pintar();
  }
  function sugerir() {
    const t = campo.value.trim();
    if (!t || document.activeElement !== campo) return fecharSug();
    const of = ofertaDe(t);
    sugestoes = [...(of && of.nomes.length > 1 ? [{ tipo: 'oferta', nome: of.nomes.join(' + '), aplicar: of.aplicar }] : []), ...sugerirTermos(t, estado.ideias)].slice(0, 6);
    if (!sugestoes.length) return fecharSug();
    marcada = -1;
    trocar(listaSug, sugestoes.map((s, k) => h('li', {
      id: `${idLista}-${k}`, role: 'option', 'aria-selected': 'false', onpointerdown: (e) => e.preventDefault(), onclick: () => usarSugestao(s),
    }, s.aplicar ? h('span.lida', null, icone('filtro', 18), h('span', null, 'Filtrar por ', h('strong', null, s.nome))) : [h('span', null, s.nome), h('span.tipo', null, GRUPOS[s.tipo]?.nome || '')])));
    listaSug.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
  }
  const pintarJa = atrasar(() => { if (raiz.isConnected) { sugerir(); pintar(); } }, 120);
  campo.addEventListener('input', () => { consulta.texto = campo.value; pintarJa(); });
  campo.addEventListener('focus', () => { if (campo.value) sugerir(); });
  campo.addEventListener('blur', () => setTimeout(fecharSug, 120));
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !listaSug.hidden) { e.preventDefault(); fecharSug(); return; }
    if (listaSug.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      marcada = (marcada + (e.key === 'ArrowDown' ? 1 : -1) + sugestoes.length + (marcada < 0 && e.key === 'ArrowUp' ? 1 : 0)) % sugestoes.length;
      [...listaSug.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === marcada)));
      campo.setAttribute('aria-activedescendant', `${idLista}-${marcada}`);
    } else if (e.key === 'Enter' && marcada >= 0) { e.preventDefault(); usarSugestao(sugestoes[marcada]); }
  });

  // ---------- pintura
  function limparTudo() {
    consulta.texto = '';
    consulta.filtros = semFiltros();
    campo.value = '';
    pintar();
    campo.focus({ preventScroll: true });
  }

  function pintarAtivos() {
    const f = consulta.filtros;
    const chip = (texto, tirar) => h('button', { type: 'button', class: 'ativo', 'aria-label': `Tirar filtro ${texto}`, onclick: tirar }, h('span', null, texto), icone('fechar', 16));
    const itens = ORDEM_GRUPOS.flatMap((g) => f[g].map((id) => chip(nomeCurto(g, id), () => alterar((x) => { x[g] = x[g].filter((y) => y !== id); }))));
    if (f.colecao) itens.push(chip(colecao(f.colecao)?.nome || 'Coleção', () => alterar((x) => { x.colecao = null; })));
    if (f.favoritas) itens.push(chip('Favoritas', () => alterar((x) => { x.favoritas = false; })));
    if (itens.length) itens.push(botao('Limpar tudo', { tipo: 'texto', aoTocar: limparTudo }));
    trocar(ativos, itens);
    ativos.hidden = !itens.length;
  }

  function selecionarEm(g) {
    return (v) => alterar((x) => { x[g] = v; });
  }

  function pintarGrupos(contagens) {
    if (largo.matches) { grupos.replaceChildren(); return; }
    const f = consulta.filtros;
    trocar(grupos,
      ORDEM_GRUPOS.map((g) => h('button', {
        type: 'button', class: 'recorte', 'aria-pressed': String(f[g].length > 0), 'aria-haspopup': 'dialog',
        onclick: () => abrirFiltro(g, contagens[g] || {}),
      }, GRUPOS[g].nome, f[g].length > 0 && h('span.conta', null, String(f[g].length)))),
      estado.colecoes.length > 0 && h('button', { type: 'button', class: 'recorte', 'aria-pressed': String(!!f.colecao), 'aria-haspopup': 'dialog', onclick: escolherColecao }, 'Coleção'),
      h('button', { type: 'button', class: 'recorte', 'aria-pressed': String(f.favoritas), onclick: () => alterar((x) => { x.favoritas = !x.favoritas; }) }, 'Favoritas'));
  }

  function abrirFiltro(g, contagens) {
    const f = abrirSeletor(g, { selecionados: consulta.filtros[g], contagens, varios: true, fecharAoEscolher: false, titulo: GRUPOS[g].nome, aoMudar: (v) => { selecionarEm(g)(v); rotular(); } });
    const b = f.el.querySelector('.folha-pe .botao span');
    const rotular = () => { const n = executar().itens.length; b.textContent = n ? `Ver ${plural(n, 'ideia', 'ideias')}` : 'Nenhuma ideia assim'; };
    rotular();
  }

  function fichasColecao() {
    return h('div.fichas', null, estado.colecoes.map((c) => ficha(c.nome, { ligada: consulta.filtros.colecao === c.id, contagem: estado.ideias.filter((i) => i.colecoes.includes(c.id)).length, aoTocar: () => alterar((x) => { x.colecao = x.colecao === c.id ? null : c.id; }) })));
  }
  function escolherColecao() {
    const f = abrirFolha({ titulo: 'Coleção', conteudo: fichasColecao() });
    f.corpo.addEventListener('click', (e) => { if (e.target.closest('.ficha')) f.fechar(); });
  }

  // Coluna de filtros no computador: silhueta sempre à vista, grupos abrem e fecham.
  function pintarLateral(contagens) {
    if (!largo.matches) { lateral.replaceChildren(); for (const k of Object.keys(paineis)) delete paineis[k]; return; }
    if (!lateral.childNodes.length) {
      // Estilo vem antes: a silhueta é alta e empurraria tudo para baixo.
      for (const g of ['estilos', ...ORDEM_GRUPOS.filter((x) => x !== 'estilos')]) {
        paineis[g] = painelGrupo(g, { selecionados: consulta.filtros[g], contagens: contagens[g] || {}, varios: true, soComUso: true, aoMudar: selecionarEm(g) });
        lateral.append(h('details', { open: g === 'partes' || g === 'estilos' }, h('summary', null, GRUPOS[g].nome, icone('abaixo', 18)), paineis[g].el));
      }
      paineis.extra = h('div.extra');
      lateral.append(paineis.extra);
    }
    for (const g of ORDEM_GRUPOS) paineis[g].atualizar({ selecionados: consulta.filtros[g], contagens: contagens[g] || {} });
    trocar(paineis.extra, h('div.fichas', null, ficha('Só favoritas', { ligada: consulta.filtros.favoritas, contagem: estado.ideias.filter((i) => i.favorita).length, aoTocar: () => alterar((x) => { x.favoritas = !x.favoritas; }) })),
      estado.colecoes.length > 0 && [h('h3', null, 'Coleções'), fichasColecao()]);
  }

  // Sem busca: atalhos pelo que já existe no acervo.
  function pintarExplorar(contagens) {
    const porEstilo = Object.entries(contagens.estilos || {}).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 8);
    trocar(explorar,
      recentes.length > 0 && h('section', null,
        h('div.titulo-linha', null, h('h2', null, 'Buscas recentes'), botao('Esquecer', { tipo: 'texto', rotulo: 'Esquecer buscas recentes', aoTocar: () => { recentes = []; db.ajustes.salvar('buscasRecentes', []).catch(() => {}); pintar(); } })),
        h('div.fichas', null, recentes.map((r) => h('button', { type: 'button', class: 'ficha', onclick: () => { consulta.texto = r; campo.value = r; lembrar(r); pintar(); } }, icone('relogio', 16), h('span', null, r))))),
      porEstilo.length > 0 && h('section', null, h('h2', null, 'Seus estilos'),
        h('div.estantes', null, porEstilo.map(([id, n]) => {
          const capa = estado.ideias.find((i) => valores(i, 'estilos').includes(id) && i.imagemIds.length);
          const m = capa && mini(capa.imagemIds[0]);
          return h('button', { type: 'button', class: 'estante', onclick: () => alterar((x) => { x.estilos = [id]; }) },
            m ? h('img', { src: m.url, alt: '' }) : h('span.sem-capa'), h('span.estante-nome', null, nomeCurto('estilos', id)), h('span.conta', null, String(n)));
        }))),
      !largo.matches && h('section', null, h('h2', null, 'Por parte do corpo'), explorarCorpo(contagens.partes || {})));
  }
  function explorarCorpo(contagens) {
    return painelGrupo('partes', { selecionados: [], contagens, varios: true, soComUso: true, aoMudar: selecionarEm('partes') }).el;
  }

  function pintar() {
    const { itens, contagens } = executar();
    const ativa = algumFiltro(consulta.filtros) || consulta.texto.trim() !== '';
    pintarAtivos();
    pintarOferta();
    pintarGrupos(contagens);
    pintarLateral(contagens);
    explorar.hidden = ativa;
    if (!ativa) pintarExplorar(contagens); else explorar.replaceChildren();
    const vazio = !estado.ideias.length;
    trocar(resumo,
      vazio ? h('div.fim', null, h('h2', null, 'Ainda não há o que buscar'), h('p', null, 'Guarde algumas ideias e procure por estilo, tema, parte do corpo ou uma frase inteira.'), h('a.botao.primario', { href: '#/adicionar' }, icone('mais', 20), h('span', null, 'Adicionar'))) : null,
      !vazio && ativa && h('div.titulo-linha', null, h('p.contagem', { role: 'status' }, itens.length ? plural(itens.length, 'ideia', 'ideias') : ''),
        itens.length > 1 && h('label.escolha', null, h('span.so-leitor', null, 'Ordem'), h('select', { onchange: (e) => { consulta.ordem = e.target.value; pintar(); } }, ORDENS.map(([v, t]) => h('option', { value: v, selected: v === consulta.ordem }, t))), icone('abaixo', 16))),
      !vazio && ativa && !itens.length && h('div.fim', null, h('h2', null, 'Nada com essa combinação'), h('p', null, 'Tire um dos filtros acima ou busque com outras palavras.'), botao('Limpar tudo', { aoTocar: limparTudo })));
    explorar.hidden = explorar.hidden || vazio;
    mural.el.hidden = !ativa && !largo.matches;
    mural.mostrar(ativa || largo.matches ? itens : [], { pedidos: [...consulta.filtros.estilos, ...(interpretar(consulta.texto).filtros.estilos || [])] });
  }

  raiz.append(h('header.topo.busca', null, h('h1.so-leitor', { tabIndex: -1 }, 'Buscar'), caixa),
    h('div.buscar', null, lateral, h('div.resultados', null, grupos, oferta, ativos, explorar, resumo, mural.el)));
  pintar();
  db.ajustes.obter('buscasRecentes', []).then((r) => { recentes = Array.isArray(r) ? r.filter((x) => typeof x === 'string') : []; if (recentes.length) pintar(); }).catch(() => {});
  const parar = ouvir(pintar);
  const aoMudarLargura = () => { lateral.replaceChildren(); pintar(); };
  largo.addEventListener('change', aoMudarLargura);
  return () => { parar(); mural.soltar(); largo.removeEventListener('change', aoMudarLargura); };
}

