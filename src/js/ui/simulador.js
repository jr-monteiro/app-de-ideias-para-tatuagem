// Telas "Meu corpo" (galeria) e simulador (editor). O motor fica em ../simulador.js.
import * as M from '../simulador.js';
import * as db from '../db.js';
import { PARTES, porId } from '../catalogo.js';
import { buscar } from '../busca.js';
import { h, s, botao, icone, trocar, plural, data, idUnico, atrasar } from './dom.js';
import { abrirFolha, confirmar, pedirTexto } from './folha.js';
import { avisar, avisarErro } from './avisos.js';
import { empilhar } from './nav.js';

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const GRAU = Math.PI / 180;
const nomeParte = (id) => porId(PARTES, id)?.nome || 'Parte não informada';
const GRUPOS = [...new Set(PARTES.map((p) => p.grupo))];

const TRACOS = {
  desfazer: 'M8.5 5 4.5 9l4 4M5 9h9a5.5 5.5 0 0 1 0 11h-3.5',
  refazer: 'M15.5 5l4 4-4 4M19 9h-9a5.5 5.5 0 0 0 0 11h3.5',
  antes: 'M12 4v16M12 6H4.5v12H12M15 6h1.5M19.5 6v2M19.5 11v2M19.5 16v2H18M15 18h.5',
  desenhos: 'M12 3.8 20.5 8.5 12 13.2 3.5 8.5zM4 12.6l8 4.4 8-4.4M4 16.4l8 4.4 8-4.4',
  tinta: 'M12 3.5c3.3 4.2 6 7 6 10.7a6 6 0 0 1-12 0C6 10.500 8.700 7.700 12 3.500zM9 14.600a3 3 0 0 0 2.800 2.900',
  fundo: 'M6.500 5.200a2.300 2.300 0 1 0 .01 0zM6.500 14.200a2.300 2.300 0 1 0 .01 0zM8.400 8.800 20 17.500M8.400 15.200 20 6.500',
  curvar: 'M5 5.500c4 2 10 2 14 0M5 12c4 2 10 2 14 0M5 18.500c4 2 10 2 14 0M5 5.500v13M19 5.500v13',
  borracha: 'M9 19.500 4 14.500 14 4.500l6 6-9 9zM9 9.500l6 6M9 19.500h11',
  opcoes: 'M4 6.500h7v11H4zM14 6.500h6v11h-6M16 10l2 2-2 2',
  duplicar: 'M8.500 8.500h11v11h-11zM5 15.500h-.500v-11h11V5',
  espelhar: 'M12 4v16M9 8 4 16h5zM15 8l5 8h-5z',
  frente: 'M12 19V5M6.500 10.500 12 5l5.500 5.500',
  tras: 'M12 5v14M6.500 13.500 12 19l5.500-5.500',
  girar: 'M7 17 17 7M11 7h6v6M7 11v6h6',
  inteira: 'M9 4.500H4.500V9M15 4.500h4.500V9M9 19.500H4.500V15M15 19.500h4.500V15',
};
function ic(nome, t = 22) {
  if (!TRACOS[nome]) return icone(nome, t);
  const v = s('svg', { viewBox: '0 0 24 24', width: t, height: t, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  v.append(s('path', { d: TRACOS[nome] }));
  return v;
}
const btIcone = (nome, rotulo, aoTocar, extra = {}) => h('button.sim-ic', { type: 'button', 'aria-label': rotulo, title: rotulo, onclick: aoTocar, ...extra }, ic(nome));

/** Guarda object URLs de uma tela e solta todos no fim. */
function gavetaDeUrls() {
  const m = new Map();
  return {
    de(chave, blob) {
      const a = m.get(chave);
      if (a && a.blob === blob) return a.url;
      if (a) URL.revokeObjectURL(a.url);
      const url = URL.createObjectURL(blob); m.set(chave, { url, blob }); return url;
    },
    soltar(chave) { const a = m.get(chave); if (a) { URL.revokeObjectURL(a.url); m.delete(chave); } },
    soltarTudo() { for (const a of m.values()) URL.revokeObjectURL(a.url); m.clear(); },
  };
}

/** Chama fn uma vez quando o nó sai da página, seja quem for que o removeu. */
function aoSair(no, fn) {
  let feito = false;
  const fim = () => { if (feito) return; feito = true; o.disconnect(); fn(); };
  const o = new MutationObserver(() => { if (!no.isConnected) fim(); });
  o.observe(document.documentElement, { childList: true, subtree: true });
  return fim;
}

function controle({ rotulo, min = 0, max = 100, passo = 1, valor, formato = (v) => `${Math.round(v)}%`, aoMexer, aoSoltar, dica }) {
  const id = idUnico('sim'), saida = h('output', { htmlFor: id });
  const campo = h('input', { type: 'range', id, min, max, step: passo });
  const por = (v) => { campo.value = v; mostrar(); };
  const mostrar = () => {
    const v = +campo.value; saida.textContent = formato(v); campo.setAttribute('aria-valuetext', formato(v));
    const x = (n) => ((n - min) / (max - min)) * 100, z = x(limitar(0, min, max)); // preenche a partir do zero
    campo.style.setProperty('--sim-a', `${Math.min(z, x(v))}%`); campo.style.setProperty('--sim-p', `${Math.max(z, x(v))}%`);
  };
  campo.addEventListener('input', () => { mostrar(); aoMexer(+campo.value); });
  campo.addEventListener('change', () => aoSoltar?.(+campo.value));
  por(valor);
  const el = h('div.sim-controle', { title: dica }, h('label', { htmlFor: id }, rotulo), saida, campo);
  el.por = por;
  return el;
}

function segmento(rotulo, opcoes, atual, aoEscolher) {
  const el = h('div.sim-seg', { role: 'group', 'aria-label': rotulo });
  const bts = opcoes.map(([id, nome]) => h('button', { type: 'button', 'aria-pressed': String(id === atual), onclick: () => { marcar(id); aoEscolher(id); } }, nome));
  const marcar = (id) => bts.forEach((b, i) => b.setAttribute('aria-pressed', String(opcoes[i][0] === id)));
  el.append(...bts); el.marcar = marcar;
  return el;
}

const seletorDeParte = (valor, id) => h('select', { id, required: true },
  h('option', { value: '', disabled: true, selected: !valor }, 'Escolha a parte'),
  GRUPOS.map((g) => { const o = h('optgroup', PARTES.filter((p) => p.grupo === g).map((p) => h('option', { value: p.id, selected: p.id === valor }, p.nome))); o.label = g; return o; }));

// ================================================================ adicionar foto

const DICAS = ['Luz difusa, de janela, sem flash', 'Celular reto, de frente para a pele', 'Enquadre a parte inteira, com folga'];

function escolherArquivo(camera) {
  return new Promise((ok) => {
    const i = h('input', { type: 'file', accept: 'image/*' });
    if (camera) i.setAttribute('capture', 'environment');
    i.hidden = true;
    i.addEventListener('change', () => { ok(i.files[0] || null); i.remove(); });
    i.addEventListener('cancel', () => { ok(null); i.remove(); });
    document.body.append(i); i.click();
  });
}

/** Abre a folha de nova foto; devolve a FotoCorpo gravada ou null. */
async function adicionarFoto() {
  let pronta = null, url = null, gravada = null;
  const mostrar = (corpo, fechar) => {
    const idP = idUnico('sim'), idT = idUnico('sim'), erro = h('p.sim-erro', { role: 'alert' });
    const parte = seletorDeParte(null, idP), titulo = h('input', { type: 'text', id: idT, maxLength: 80, autocomplete: 'off', placeholder: 'Ex.: braço esquerdo, com a rosa' });
    url = URL.createObjectURL(pronta.mini);
    const salvar = h('button.botao.primario', { type: 'submit' }, 'Guardar foto');
    trocar(corpo, h('form.sim-form', {
      onsubmit: async (e) => {
        e.preventDefault(); if (!parte.value) { erro.textContent = 'Diga qual parte do corpo aparece na foto.'; parte.focus(); return; }
        salvar.disabled = true; erro.textContent = '';
        try { gravada = await db.fotosCorpo.salvar({ ...pronta, titulo: titulo.value.trim(), parte: parte.value, notas: '' }); fechar(); }
        catch (x) { salvar.disabled = false; erro.textContent = x?.message || 'Não consegui guardar a foto.'; }
      },
    },
    h('img.sim-previa-foto', { src: url, alt: 'Foto escolhida' }),
    h('div.campo', null, h('label', { htmlFor: idP }, 'Parte do corpo'), parte),
    h('div.campo', null, h('label', { htmlFor: idT }, 'Nome da foto (opcional)'), titulo),
    erro, h('div.sim-acoes', null, botao('Trocar foto', { aoTocar: () => { URL.revokeObjectURL(url); url = null; inicio(corpo, fechar); } }), salvar)));
    parte.focus();
  };
  const inicio = (corpo, fechar) => {
    const estado = h('p.sim-erro', { role: 'alert' });
    const pegar = async (camera) => {
      const arq = await escolherArquivo(camera); if (!arq) return;
      estado.textContent = ''; corpo.setAttribute('aria-busy', 'true');
      try { pronta = await db.prepararImagem(arq); mostrar(corpo, fechar); }
      catch (e) { estado.textContent = e?.message || 'Não consegui abrir esta imagem.'; }
      finally { corpo.removeAttribute('aria-busy'); }
    };
    trocar(corpo, h('div.sim-form', null,
      h('ul.sim-dicas', null, DICAS.map((d) => h('li', null, d))),
      h('div.sim-origens', null,
        matchMedia('(pointer: coarse)').matches && botao('Tirar foto', { icone: 'camera', tipo: 'primario', aoTocar: () => pegar(true) }),
        botao('Escolher da galeria', { icone: 'galeria', tipo: matchMedia('(pointer: coarse)').matches ? '' : 'primario', aoTocar: () => pegar(false) })),
      estado, h('p.sim-nota', null, 'A foto fica só neste aparelho. Ela só sai daqui se você exportar um backup.')));
  };
  const f = abrirFolha({ titulo: 'Nova foto do corpo', conteudo: () => null });
  inicio(f.corpo, () => f.fechar());
  await f.fechada;
  if (url) URL.revokeObjectURL(url);
  return gravada;
}

// ================================================================ Meu corpo

let avisoFoto = null; // some ao abrir o simulador, para não cobrir os controles

export async function telaMeuCorpo(container, { aoAbrir } = {}) {
  const urls = gavetaDeUrls(), raiz = h('section.sim-corpo', { 'aria-labelledby': 'sim-titulo-corpo' });
  let filtro = null, fotos = [], sims = [], vivo = true;
  const abrir = (alvo) => {
    if (aoAbrir) return aoAbrir(alvo);
    return abrirSimulador(container, { ...alvo, aoFechar: () => carregar() });
  };
  const nova = async () => {
    try {
      const f = await adicionarFoto(); if (!f || !vivo) return;
      await carregar();
      avisoFoto = avisar('Foto guardada.', { acao: { texto: 'Simular nela', fn: () => abrir({ fotoCorpoId: f.id }) } });
    } catch (e) { avisarErro(e); }
  };

  async function detalheFoto(f) {
    const ligadas = sims.filter((x) => x.fotoCorpoId === f.id), idP = idUnico('sim'), idT = idUnico('sim'), idN = idUnico('sim');
    const chave = `det-${f.id}`, parte = seletorDeParte(f.parte, idP);
    const titulo = h('input', { type: 'text', id: idT, value: f.titulo, maxLength: 80, autocomplete: 'off' }), notas = h('textarea', { id: idN, value: f.notas, rows: 2 });
    const mudou = () => parte.value !== (f.parte || '') || titulo.value.trim() !== f.titulo || notas.value.trim() !== f.notas;
    const gravar = async () => { if (mudou()) await db.fotosCorpo.salvar({ ...f, parte: parte.value || f.parte, titulo: titulo.value.trim(), notas: notas.value.trim() }); };
    let destino = null, apagar = false;
    const folha = abrirFolha({
      titulo: f.titulo || nomeParte(f.parte), classe: 'sim-folha-foto',
      conteudo: (fechar) => h('div.sim-form', null,
        h('img.sim-foto-grande', { src: urls.de(chave, f.blob), alt: `Foto: ${nomeParte(f.parte)}` }),
        h('div.campo', null, h('label', { htmlFor: idP }, 'Parte do corpo'), parte),
        h('div.campo', null, h('label', { htmlFor: idT }, 'Nome da foto'), titulo),
        h('div.campo', null, h('label', { htmlFor: idN }, 'Notas'), notas),
        h('div.sim-acoes', null, botao('Apagar foto', { icone: 'lixo', aoTocar: () => { apagar = true; fechar(); } }),
          botao('Simular nesta foto', { tipo: 'primario', aoTocar: () => { destino = { fotoCorpoId: f.id }; fechar(); } }))),
    });
    await folha.fechada; urls.soltar(chave);
    try {
      if (apagar) {
        const ok = await confirmar({ titulo: 'Apagar esta foto?', texto: ligadas.length ? `Também ${ligadas.length === 1 ? 'será apagada a simulação feita' : `serão apagadas as ${ligadas.length} simulações feitas`} nela. Não dá para desfazer.` : 'Não dá para desfazer.', acao: 'Apagar foto' });
        if (!ok) return;
        for (const x of ligadas) await db.simulacoes.apagar(x.id);
        await db.fotosCorpo.apagar(f.id); avisar('Foto apagada.');
      } else { await gravar(); if (destino) abrir(destino); }
    } catch (e) { avisarErro(e); }
  }

  async function detalheSim(x) {
    const chave = `sim-${x.id}`; let acao = null;
    const folha = abrirFolha({
      titulo: x.titulo || 'Simulação', classe: 'sim-folha-foto',
      conteudo: (fechar) => {
        const vai = (a) => () => { acao = a; fechar(); };
        return h('div.sim-form', null,
          x.previa && h('img.sim-foto-grande', { src: urls.de(chave, x.previa), alt: `Prévia de ${x.titulo || 'simulação'}` }),
          h('p.sim-nota', null, `Alterada em ${data(x.atualizadaEm || x.criadaEm)}`),
          h('div.sim-acoes', null, botao('Apagar', { icone: 'lixo', aoTocar: vai('apagar') }), botao('Renomear', { icone: 'lapis', aoTocar: vai('nome') }), botao('Editar simulação', { tipo: 'primario', aoTocar: vai('editar') })));
      },
    });
    await folha.fechada;
    try {
      if (acao === 'editar') abrir({ simulacaoId: x.id });
      else if (acao === 'nome') { const t = await pedirTexto({ titulo: 'Renomear simulação', rotulo: 'Nome', valor: x.titulo }); if (t) await db.simulacoes.salvar({ ...x, titulo: t, rascunho: false }); }
      else if (acao === 'apagar' && await confirmar({ titulo: 'Apagar esta simulação?', texto: 'A foto e a ideia continuam guardadas.', acao: 'Apagar simulação' })) { await db.simulacoes.apagar(x.id); avisar('Simulação apagada.'); }
    } catch (e) { avisarErro(e); }
  }

  const cartao = (src, titulo, sub, alt, aoTocar) => h('button.sim-cartao', { type: 'button', onclick: aoTocar },
    h('span.sim-cartao-img', null, src ? h('img', { src, alt, loading: 'lazy', decoding: 'async' }) : ic('desenhos', 32)), h('span.sim-cartao-tit', null, titulo), sub && h('span.sim-cartao-sub', null, sub));

  function desenhar() {
    const cab = h('header.sim-corpo-topo', null, h('h1', { id: 'sim-titulo-corpo' }, 'Meu corpo'),
      fotos.length > 0 && botao('Adicionar foto', { icone: 'mais', tipo: 'primario', aoTocar: nova }));
    if (!fotos.length && !sims.length) {
      trocar(raiz, cab, h('div.sim-vazio', null, ilustracaoVazia(),
        h('h2', null, 'Veja a tatuagem antes da agulha'),
        h('p', null, 'Guarde uma foto do braço, da perna ou das costas e coloque suas ideias por cima, ao lado das tatuagens que você já tem.'),
        h('ul.sim-dicas', null, DICAS.map((d) => h('li', null, d))),
        botao('Adicionar primeira foto', { icone: 'mais', tipo: 'primario', aoTocar: nova }),
        h('p.sim-nota', null, 'As fotos ficam só neste aparelho. Nada é enviado para a internet.')));
      return;
    }
    const conta = new Map(); for (const f of fotos) { const g = porId(PARTES, f.parte)?.grupo || 'Outras'; conta.set(g, (conta.get(g) || 0) + 1); }
    if (filtro && !conta.has(filtro)) filtro = null;
    const chip = (g, nome, n) => h('button.sim-chip', { type: 'button', 'aria-pressed': String(filtro === g), onclick: () => { filtro = g; desenhar(); raiz.querySelector('.sim-chip[aria-pressed=true]')?.focus(); } }, nome, h('span', null, String(n)));
    const visiveis = fotos.filter((f) => !filtro || (porId(PARTES, f.parte)?.grupo || 'Outras') === filtro);
    trocar(raiz, cab,
      conta.size > 1 && h('div.sim-chips', { role: 'group', 'aria-label': 'Filtrar por parte do corpo' }, chip(null, 'Todas', fotos.length), [...GRUPOS, 'Outras'].filter((g) => conta.has(g)).map((g) => chip(g, g, conta.get(g)))),
      h('h2.sim-secao', null, plural(visiveis.length, 'foto', 'fotos')),
      h('div.sim-grade', null, visiveis.map((f) => cartao(urls.de(f.id, f.mini || f.blob), f.titulo || nomeParte(f.parte), f.titulo ? nomeParte(f.parte) : data(f.criadaEm), `Foto: ${nomeParte(f.parte)}`, () => detalheFoto(f)))),
      h('h2.sim-secao', null, 'Simulações'),
      sims.length ? h('div.sim-grade', null, sims.map((x) => cartao(x.previa && urls.de(x.id, x.previa), x.titulo || 'Simulação', x.rascunho ? 'Rascunho, não salva' : data(x.atualizadaEm || x.criadaEm), `Simulação: ${x.titulo || 'sem nome'}`, () => detalheSim(x))))
        : h('p.sim-nota', null, 'Nenhuma ainda. Toque numa foto e escolha "Simular nesta foto".'),
      h('p.sim-nota.sim-privado', null, 'As fotos ficam só neste aparelho.'));
  }

  async function carregar() {
    if (!vivo) return;
    [fotos, sims] = await Promise.all([db.fotosCorpo.listar(), db.simulacoes.listar()]);
    fotos.sort((a, b) => (b.criadaEm || 0) - (a.criadaEm || 0)); sims.sort((a, b) => (b.atualizadaEm || 0) - (a.atualizadaEm || 0));
    if (vivo) desenhar();
  }
  const recarregar = atrasar(() => carregar().catch(avisarErro), 60);
  const cancelar = db.aoMudar(({ loja }) => { if (loja === 'fotosCorpo' || loja === 'simulacoes') recarregar(); });
  container.append(raiz);
  const sair = aoSair(raiz, () => { vivo = false; cancelar(); urls.soltarTudo(); });
  try { await carregar(); }
  catch (e) { trocar(raiz, h('h1', { id: 'sim-titulo-corpo' }, 'Meu corpo'), h('p.sim-erro', { role: 'alert' }, e?.message || 'Não consegui ler suas fotos.'), botao('Tentar de novo', { aoTocar: () => carregar().catch(avisarErro) })); }
  return { destruir() { raiz.remove(); sair(); } };
}

function ilustracaoVazia() { // antebraço em traço, com o desenho em posição
  const v = s('svg', { viewBox: '0 0 220 150', class: 'sim-ilustracao', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  v.append(s('path', { d: 'M4 38c44-12 84-8 122 6 22 8 44 10 88 6M4 118c46 10 88 4 124-12 20-9 46-14 86-14' }),
    s('path', { class: 'sim-ilu-acento', d: 'M72 48h54v58H72z', 'stroke-dasharray': '5 6' }),
    s('path', { class: 'sim-ilu-acento', d: 'M99 58c8 9 15 13 15 22 0 7-6 11-11 8 0 5 1 8 4 11H91c3-3 4-6 4-11-5 3-11-1-11-8 0-9 7-13 15-22z' }));
  return v;
}

// ================================================================ simulador

const FERRAMENTAS = [['desenhos', 'Desenhos'], ['tinta', 'Tinta'], ['fundo', 'Fundo'], ['curvar', 'Curvar'], ['borracha', 'Borracha'], ['opcoes', 'Opções']];

export async function abrirSimulador(container, { fotoCorpoId, ideiaId, imagemId, simulacaoId, aoFechar } = {}) {
  avisoFoto?.fechar(); avisoFoto = null;
  const urls = gavetaDeUrls();
  let foto = null, bmpFoto = null, P = 1, simulacao = null;
  let camadas = [], sel = null, hist = [], pos = -1, posSalva = -1;
  let ferramenta = 'desenhos', modoCurva = 'cilindro', vista = { z: 1, x: 0, y: 0 };
  let antes = false, vivo = true, saindo = false, rascunhoId = null;
  const pincel = { modo: 'apagar', tamanho: 0.05, macia: 0.4 };
  const recursos = new Map(), carregando = new Map(), nomesDeIdeia = new Map();

  // ---------- estrutura
  const canvas = h('canvas.sim-canvas'), linhas = s('svg', { class: 'sim-linhas', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
  const alcas = h('div.sim-alcas'), cursor = h('div.sim-cursor', { hidden: true });
  const quadro = h('div.sim-quadro', { hidden: true }, canvas, linhas, alcas, cursor);
  const btInteira = h('button.sim-inteira', { type: 'button', hidden: true, onclick: () => { vista = { z: 1, x: 0, y: 0 }; posicionar(); } }, ic('inteira', 18), h('span', null, 'Foto inteira'));
  const palco = h('div.sim-palco', { tabIndex: 0, role: 'group', 'aria-label': 'Foto com os desenhos. Setas movem, mais e menos mudam o tamanho, colchetes giram, E espelha, Delete tira, espaço mostra o antes.' }, quadro, btInteira);
  const bDesfazer = btIcone('desfazer', 'Desfazer', () => irPara(pos - 1)), bRefazer = btIcone('refazer', 'Refazer', () => irPara(pos + 1));
  const bAntes = h('button.sim-antes', { type: 'button', 'aria-pressed': 'false', title: 'Segure para ver a foto sem os desenhos' }, ic('antes', 20), h('span', null, 'Antes'));
  const bExportar = btIcone('baixar', 'Exportar imagem', () => exportar()), bSalvar = h('button.botao.primario.sim-salvar', { type: 'button', 'aria-live': 'polite', onclick: () => salvar() }, 'Salvar');
  const topo = h('header.sim-topo', null, btIcone('fechar', 'Fechar simulador', () => pedirSaida()), bDesfazer, bRefazer, h('span.sim-espaco'), bAntes, bExportar, bSalvar);
  const painel = h('div.sim-painel', { role: 'region', 'aria-label': 'Ajustes da ferramenta' });
  const barra = h('nav.sim-ferramentas', { 'aria-label': 'Ferramentas' }, FERRAMENTAS.map(([id, nome]) => h('button', { type: 'button', dados: { id }, onclick: () => trocarFerramenta(id) }, ic(id), h('span', null, nome))));
  const raiz = h('section.sim-raiz', { 'aria-label': 'Simulador' }, topo, palco, h('div.sim-lado', null, painel, barra));
  container.append(raiz);
  document.documentElement.classList.add('sim-aberto');

  const camada = () => camadas.find((c) => c.id === sel) || null;
  const bmp = (c) => recursos.get(c.imagemId);
  const aspecto = (c) => { const b = bmp(c); return b ? M.aspectoDaCamada(c, b.width, b.height) : 1; };

  // ---------- imagens
  async function garantir(id) {
    if (recursos.has(id)) return recursos.get(id);
    if (!carregando.has(id)) carregando.set(id, (async () => {
      const im = await db.imagens.obter(id); if (!im) return null;
      const b = await M.abrirBitmap(im.blob);
      if (!vivo) { b.close?.(); return null; }
      recursos.set(id, b);
      const uso = new Set(camadas.map((c) => c.imagemId)); uso.add(id);
      for (const k of [...recursos.keys()]) if (recursos.size > 7 && !uso.has(k)) { recursos.get(k).close?.(); recursos.delete(k); }
      return b;
    })().finally(() => carregando.delete(id)));
    return carregando.get(id);
  }
  async function garantirTodas() {
    const faltam = [...new Set(camadas.map((c) => c.imagemId))].filter((id) => !recursos.has(id));
    if (!faltam.length) return;
    await Promise.all(faltam.map((id) => garantir(id).catch(() => null)));
    if (vivo) { pedir(); desenharAlcas(); }
  }
  async function urlDaMini(id) {
    const im = await db.imagens.obter(id); return im && vivo ? urls.de(`mini-${id}`, im.mini || im.blob) : null;
  }
  function miniatura(id, alt = '') { const i = h('img', { alt, decoding: 'async', draggable: false }); urlDaMini(id).then((u) => { if (u) i.src = u; }).catch(() => {}); return i; }

  // ---------- desenho na tela
  let quadroPedido = 0, tFim = 0, ladoPrevia = 900, mexendo = false;
  function pedir(rapido = false) {
    if (!bmpFoto || !vivo) return;
    mexendo = rapido; clearTimeout(tFim);
    if (rapido) tFim = setTimeout(() => pedir(false), 220);
    if (!quadroPedido) quadroPedido = requestAnimationFrame(() => {
      quadroPedido = 0; if (!vivo) return;
      const t0 = performance.now();
      try {
        M.renderizar(canvas, bmpFoto, antes ? [] : camadas, recursos, { qualidade: mexendo ? ladoPrevia : 'total', texturaMax: mexendo ? 700 : 1400 });
      } catch (e) { avisarErro(e); return; }
      const dt = performance.now() - t0;
      if (mexendo) { // o aparelho dita a resolução da prévia
        if (dt > 30 && ladoPrevia > 420) ladoPrevia = Math.max(420, Math.round(ladoPrevia * 0.8));
        else if (dt < 11 && ladoPrevia < 1000) ladoPrevia = Math.min(1000, Math.round(ladoPrevia * 1.12));
      }
    });
  }
  function posicionar() {
    if (!bmpFoto) return;
    const L = palco.clientWidth, A = palco.clientHeight; if (!L || !A) return;
    const w = Math.min(L, A / P), hh = w * P;
    const mx = Math.max(0, (w * vista.z - L) / 2 + 24 * (vista.z > 1)), my = Math.max(0, (hh * vista.z - A) / 2 + 24 * (vista.z > 1));
    vista.x = limitar(vista.x, -mx, mx); vista.y = limitar(vista.y, -my, my);
    Object.assign(quadro.style, { width: `${w}px`, height: `${hh}px`, left: `${(L - w) / 2}px`, top: `${(A - hh) / 2}px`, transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.z})` });
    quadro.style.setProperty('--sim-inv', 1 / vista.z);
    btInteira.hidden = vista.z < 1.02;
    desenharAlcas();
  }
  const pontoFoto = (e) => { const r = quadro.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };

  function desenharAlcas() {
    linhas.setAttribute('viewBox', `0 0 1000 ${1000 * P}`);
    const c = camada(), ok = c && bmp(c) && !antes; linhas.replaceChildren();
    const usados = new Set();
    const alca = (chave, x, y, cria) => { let b = [...alcas.children].find((i) => i.dataset.chave === chave); if (!b) { b = cria(); b.dataset.chave = chave; alcas.append(b); } b.style.left = `${x * 100}%`; b.style.top = `${y * 100}%`; usados.add(chave); return b; };
    if (ok && ferramenta !== 'borracha') {
      const pts = M.contornoDaCamada(c, aspecto(c), P), d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 1000).toFixed(1)} ${(y * 1000 * P).toFixed(1)}`).join('') + 'Z';
      linhas.append(s('path', { d, class: 'sim-contorno-fora' }), s('path', { d, class: 'sim-contorno' }));
      const malha = ferramenta === 'curvar' && modoCurva === 'malha' && c.malha, f = M.mapeador(c, aspecto(c), P);
      if (ferramenta === 'curvar' && (malha || c.curvatura > 0.004)) {
        let g = ''; const n = malha ? c.malha.cols - 1 : 4, m = malha ? c.malha.linhas - 1 : 4, tr = (u, v, i) => { const p = f(u, v); g += `${i ? 'L' : 'M'}${(p[0] * 1000).toFixed(1)} ${(p[1] * 1000).toFixed(1)}`; };
        for (let i = 1; i < n; i++) for (let k = 0; k <= 16; k++) tr(i / n, k / 16, k);
        for (let j = 1; j < m; j++) for (let k = 0; k <= 16; k++) tr(k / 16, j / m, k);
        linhas.append(s('path', { d: g, class: 'sim-grelha' }));
      }
      if (malha) {
        const { cols, linhas: ls } = c.malha;
        for (let j = 0; j < ls; j++) for (let i = 0; i < cols; i++) { const p = f(i / (cols - 1), j / (ls - 1)); alca(`m${cols}-${i}-${j}`, p[0], p[1] / P, () => pontoDeMalha(i, j)); }
      } else {
        const canto = f(1, 1), fora = f(0.5, 0.5), vx = canto[0] - fora[0], vy = canto[1] - fora[1], n = Math.hypot(vx, vy) || 1, folga = 0.018 / vista.z;
        alca('canto', limitar(canto[0] + (vx / n) * folga, 0.02, 0.98), limitar((canto[1] + (vy / n) * folga) / P, 0.02, 0.98), alcaDeCanto);
        if (ferramenta === 'curvar' && modoCurva === 'cilindro' && c.curvatura > 0.004) {
          const e = c.eixoCurvatura, r = Math.max(0.16, Math.min(0.32, c.escala * aspecto(c) * 0.62)), ax = -Math.sin(e) * r, ay = Math.cos(e) * r;
          linhas.append(s('path', { d: `M${(c.x - ax) * 1000} ${(c.y * P - ay) * 1000}L${(c.x + ax) * 1000} ${(c.y * P + ay) * 1000}`, class: 'sim-eixo' }));
          alca('eixo', limitar(c.x - ax, 0.02, 0.98), limitar(c.y - ay / P, 0.02, 0.98), alcaDeEixo);
        }
      }
    }
    for (const b of [...alcas.children]) if (!usados.has(b.dataset.chave)) b.remove();
  }

  // ---------- estado e histórico
  function por(patch, rapido = true) {
    camadas = camadas.map((c) => (c.id === sel ? { ...c, ...patch } : c)); pedir(rapido); desenharAlcas();
  }
  function marcarPonto() {
    hist = hist.slice(0, pos + 1); hist.push({ camadas, sel }); if (hist.length > 60) { hist.shift(); posSalva--; } pos = hist.length - 1; estadoDosBotoes();
  }
  const gravarPonto = () => { if (hist[pos]?.camadas !== camadas) marcarPonto(); };
  function irPara(n) {
    if (n < 0 || n >= hist.length || gesto) return;
    pos = n; camadas = hist[n].camadas; sel = camadas.some((c) => c.id === sel) ? sel : camadas.some((c) => c.id === hist[n].sel) ? hist[n].sel : camadas.at(-1)?.id || null;
    if (ferramenta === 'curvar' && modoCurva === 'malha') garantirMalha();
    estadoDosBotoes(); pedir(); desenharAlcas(); montarPainel(); garantirTodas();
  }
  const sujo = () => pos !== posSalva && camadas.length > 0;
  function estadoDosBotoes() {
    bDesfazer.disabled = pos <= 0; bRefazer.disabled = pos >= hist.length - 1; bAntes.disabled = bExportar.disabled = !camadas.length;
    bSalvar.disabled = !sujo(); bSalvar.textContent = simulacao && !sujo() && camadas.length ? 'Salvo' : 'Salvar';
  }
  function selecionar(id) { if (sel === id) return; sel = id; desenharAlcas(); montarPainel(); }

  // ---------- gestos
  const dedos = new Map(); let gesto = null;
  const doisDaVista = () => ferramenta === 'borracha' || (ferramenta === 'curvar' && modoCurva === 'malha');
  function iniciarGesto(tipo, extra) { gesto = { tipo, antes: camadas, ...extra }; raiz.classList.add('sim-mexendo'); }
  function encerrarGesto(cancelado = false) {
    if (!gesto) return; const g = gesto; gesto = null; raiz.classList.remove('sim-mexendo');
    if (cancelado) { camadas = g.antes; } else gravarPonto();
    pedir(); desenharAlcas(); g.fim?.();
  }
  function comecarDois() {
    const [a, b] = [...dedos.values()];
    if (gesto) { const cancela = gesto.tipo === 'pincel'; encerrarGesto(cancela); }
    if (doisDaVista()) { iniciarGesto('vista', { v: { ...vista }, a, b }); return; }
    const c = camada(); if (!c) return;
    iniciarGesto('dois', { ini: c, a: pontoFoto(a), b: pontoFoto(b) });
  }
  palco.addEventListener('pointerdown', (e) => {
    if (!bmpFoto || e.target.closest('.sim-inteira') || (e.pointerType === 'mouse' && e.button > 1)) return;
    if (e.target.closest('.sim-alca') && dedos.size === 0) return;
    palco.setPointerCapture(e.pointerId); dedos.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (dedos.size === 2) { comecarDois(); return; }
    if (dedos.size > 2) return;
    const p = pontoFoto(e);
    if (e.button === 1) { e.preventDefault(); iniciarGesto('mover-vista', { v: { ...vista }, x: e.clientX, y: e.clientY }); return; }
    if (ferramenta === 'borracha') {
      const c = camada(); if (!c) return;
      const m = c.mascara ? M.copiarMascara(c.mascara) : M.novaMascara(1000, 1000 * P);
      iniciarGesto('pincel', { m, ant: p, fim: () => { if (!c.mascara) montarPainel(); } }); passarPincel(p, p); return;
    }
    if (doisDaVista()) { iniciarGesto('mover-vista', { v: { ...vista }, x: e.clientX, y: e.clientY }); return; }
    const acha = [...camadas].reverse().filter((c) => bmp(c) && M.pontoNaCamada(p[0], p[1], c, { aspecto: aspecto(c), propFoto: P })).map((c) => c.id);
    if (acha.length && !acha.includes(sel)) selecionar(acha[0]);
    const c = camada(); if (!c) return;
    iniciarGesto('mover', { ini: c, p, toque: acha[0], andou: false, cx: e.clientX, cy: e.clientY });
  });
  palco.addEventListener('pointermove', (e) => {
    if (ferramenta === 'borracha' && e.pointerType !== 'touch') moverCursor(pontoFoto(e));
    if (!dedos.has(e.pointerId)) return;
    dedos.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY }); if (!gesto) return;
    const g = gesto;
    if (g.tipo === 'dois' && dedos.size >= 2) { const [a, b] = [...dedos.values()]; por(M.gestoDoisDedos(g.ini, g.a, g.b, pontoFoto(a), pontoFoto(b), P)); }
    else if (g.tipo === 'vista' && dedos.size >= 2) {
      const [a, b] = [...dedos.values()], r = palco.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const d0 = Math.hypot(g.a.clientX - g.b.clientX, g.a.clientY - g.b.clientY) || 1, d1 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z = limitar((g.v.z * d1) / d0, 1, 6), k = z / g.v.z;
      const m0x = (g.a.clientX + g.b.clientX) / 2 - cx, m0y = (g.a.clientY + g.b.clientY) / 2 - cy, m1x = (a.clientX + b.clientX) / 2 - cx, m1y = (a.clientY + b.clientY) / 2 - cy;
      vista = { z, x: m1x - (m0x - g.v.x) * k, y: m1y - (m0y - g.v.y) * k }; posicionar();
    } else if (g.tipo === 'mover-vista') { vista = { ...vista, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y }; posicionar(); }
    else if (g.tipo === 'mover') {
      if (!g.andou && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 4) return;
      g.andou = true; const p = pontoFoto(e); por({ x: limitar(g.ini.x + p[0] - g.p[0], -0.1, 1.1), y: limitar(g.ini.y + p[1] - g.p[1], -0.1, 1.1) });
    } else if (g.tipo === 'pincel') {
      const lista = e.getCoalescedEvents?.() || []; for (const q of lista.length ? lista : [e]) { const p = pontoFoto(q); passarPincel(g.ant, p); g.ant = p; }
      moverCursor(g.ant);
    }
  });
  const soltar = (e) => {
    if (!dedos.delete(e.pointerId) || !gesto) return;
    if (gesto.tipo === 'mover' && !gesto.andou && gesto.toque && gesto.toque !== sel) selecionar(gesto.toque);
    if (dedos.size === 0 || gesto.tipo === 'dois' || gesto.tipo === 'vista') encerrarGesto(e.type === 'pointercancel' && gesto.tipo === 'pincel');
    if (e.pointerType === 'touch') cursor.hidden = true;
  };
  palco.addEventListener('pointerup', soltar); palco.addEventListener('pointercancel', soltar);
  palco.addEventListener('pointerleave', () => { if (!gesto) cursor.hidden = true; });
  let tRoda = 0;
  palco.addEventListener('wheel', (e) => {
    e.preventDefault(); const passo = Math.exp(-limitar(e.deltaY || e.deltaX, -120, 120) * 0.0016);
    if (e.ctrlKey || doisDaVista()) {
      const r = palco.getBoundingClientRect(), mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2, z = limitar(vista.z * passo ** 1.6, 1, 6), k = z / vista.z;
      vista = { z, x: mx - (mx - vista.x) * k, y: my - (my - vista.y) * k }; posicionar(); return;
    }
    const c = camada(); if (!c || gesto) return;
    por(e.shiftKey ? { rotacao: M.normalizarAngulo(c.rotacao + (e.deltaY || e.deltaX) * 0.0015) } : { escala: limitar(c.escala * passo, 0.02, 4) });
    clearTimeout(tRoda); tRoda = setTimeout(gravarPonto, 350);
  }, { passive: false });

  function passarPincel(a, b) {
    M.pincelar(gesto.m, a, b, pincel.tamanho, { devolver: pincel.modo === 'devolver', dureza: 1 - pincel.macia });
    por({ mascara: gesto.m });
  }
  function moverCursor(p) { cursor.hidden = ferramenta !== 'borracha' || !camada(); cursor.style.left = `${p[0] * 100}%`; cursor.style.top = `${p[1] * 100}%`; cursor.style.width = `${pincel.tamanho * 200}%`; }

  /** Alça arrastável; mover(p, inicio) recebe pontos em 0..1 da foto. */
  function arrastavel(b, { comecar, mover }) {
    let ini = null;
    b.addEventListener('pointerdown', (e) => { if (gesto || (e.pointerType === 'mouse' && e.button)) return; e.stopPropagation(); e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId); ini = { p: pontoFoto(e), c: camada(), ...comecar?.(pontoFoto(e)) }; iniciarGesto('alca'); });
    b.addEventListener('pointermove', (e) => { if (ini) mover(pontoFoto(e), ini); });
    const fim = () => { if (ini) { ini = null; encerrarGesto(); atualizarControles(); } };
    b.addEventListener('pointerup', fim); b.addEventListener('pointercancel', fim);
    return b;
  }
  const alcaDeCanto = () => arrastavel(h('button.sim-alca.sim-alca-canto', { type: 'button', tabIndex: -1, 'aria-label': 'Arraste para girar e mudar o tamanho' }, h('span', null, ic('girar', 16))), {
    mover(p, i) {
      const c = i.c, a0 = [i.p[0] - c.x, (i.p[1] - c.y) * P], a1 = [p[0] - c.x, (p[1] - c.y) * P], d0 = Math.hypot(...a0) || 1e-3;
      let rot = M.normalizarAngulo(c.rotacao + Math.atan2(a1[1], a1[0]) - Math.atan2(a0[1], a0[0]));
      const reto = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(rot - reto) < 2.2 * GRAU) rot = reto;
      por({ rotacao: rot, escala: limitar((c.escala * Math.hypot(...a1)) / d0, 0.02, 4) });
    },
  });
  const alcaDeEixo = () => arrastavel(h('button.sim-alca.sim-alca-eixo', { type: 'button', tabIndex: -1, 'aria-label': 'Arraste para alinhar com o braço ou a perna' }, h('span')), {
    mover(p, i) { let a = Math.atan2(p[0] - i.c.x, -(p[1] - i.c.y) * P); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; por({ eixoCurvatura: a }); atualizarControles(); },
  });
  function moverPontoMalha(i, j, dx, dy, base) { // dx,dy em unidades de largura da foto
    const c = base, r = -c.rotacao, k = j * c.malha.cols + i, pontos = c.malha.pontos.map((p) => [...p]);
    pontos[k][0] += (dx * Math.cos(r) - dy * Math.sin(r)) / c.escala; pontos[k][1] += (dx * Math.sin(r) + dy * Math.cos(r)) / c.escala;
    por({ malha: { ...c.malha, pontos } });
  }
  const pontoDeMalha = (i, j) => {
    const b = arrastavel(h('button.sim-alca.sim-alca-malha', { type: 'button', 'aria-label': `Ponto da malha, coluna ${i + 1}, linha ${j + 1}. Setas movem.` }, h('span')), { mover: (p, ini) => moverPontoMalha(i, j, p[0] - ini.p[0], (p[1] - ini.p[1]) * P, ini.c) });
    b.addEventListener('keydown', (e) => { const d = SETAS[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const q = e.shiftKey ? 0.02 : 0.004; moverPontoMalha(i, j, d[0] * q, d[1] * q, camada()); depoisDaTecla(); });
    return b;
  };

  // ---------- teclado
  const SETAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const depoisDaTecla = atrasar(() => gravarPonto(), 400);
  const verAntes = (v) => { if (antes === v || (v && !camadas.length)) return; antes = v; bAntes.setAttribute('aria-pressed', String(v)); raiz.classList.toggle('sim-vendo-antes', v); pedir(); desenharAlcas(); };
  raiz.addEventListener('keydown', (e) => {
    const cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (cmd && k === 'z') { e.preventDefault(); depoisDaTecla.agora(); irPara(pos + (e.shiftKey ? 1 : -1)); return; }
    if (cmd && k === 'y') { e.preventDefault(); irPara(pos + 1); return; }
    if (cmd && k === 's') { e.preventDefault(); if (sujo()) salvar(); return; }
    if (e.target !== palco) return;
    if (cmd && k === 'd') { e.preventDefault(); duplicar(); return; }
    if (cmd || e.altKey) return;
    if (k === ' ') { e.preventDefault(); verAntes(true); return; }
    if (k === '0') { vista = { z: 1, x: 0, y: 0 }; posicionar(); return; }
    const c = camada(); if (!c) return;
    const d = SETAS[e.key], g = e.shiftKey ? 0.03 : 0.005;
    if (d) por({ x: limitar(c.x + d[0] * g, -0.1, 1.1), y: limitar(c.y + (d[1] * g) / P, -0.1, 1.1) });
    else if (k === '+' || k === '=') por({ escala: limitar(c.escala * 1.04, 0.02, 4) });
    else if (k === '-') por({ escala: limitar(c.escala / 1.04, 0.02, 4) });
    else if (k === '[') por({ rotacao: M.normalizarAngulo(c.rotacao - 2 * GRAU) });
    else if (k === ']') por({ rotacao: M.normalizarAngulo(c.rotacao + 2 * GRAU) });
    else if (k === 'e') { espelhar(); e.preventDefault(); return; }
    else if (k === 'delete' || k === 'backspace') { e.preventDefault(); tirar(); return; }
    else return;
    e.preventDefault(); depoisDaTecla();
  });
  raiz.addEventListener('keyup', (e) => { if (e.key === ' ' && antes) verAntes(false); });
  bAntes.addEventListener('pointerdown', (e) => { bAntes.setPointerCapture(e.pointerId); verAntes(true); });
  for (const ev of ['pointerup', 'pointercancel', 'blur']) bAntes.addEventListener(ev, () => verAntes(false));
  bAntes.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); verAntes(true); } });
  bAntes.addEventListener('keyup', () => verAntes(false));
  bAntes.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- ações de camada
  function espelhar() { const c = camada(); if (!c) return; camadas = camadas.map((x) => (x === c ? M.espelharCamada(c) : x)); gravarPonto(); pedir(); desenharAlcas(); }
  function duplicar() { const c = camada(); if (!c) return; const n = M.novaCamada(c.imagemId, { ...c, id: undefined }); n.id = M.novaCamada().id; n.x = limitar(c.x + 0.06, 0, 1); n.y = limitar(c.y + 0.06, 0, 1); camadas = [...camadas, n]; sel = n.id; gravarPonto(); pedir(); desenharAlcas(); montarPainel(); }
  function tirar() { const c = camada(); if (!c) return; const i = camadas.indexOf(c); camadas = camadas.filter((x) => x !== c); sel = camadas[Math.min(i, camadas.length - 1)]?.id || null; gravarPonto(); pedir(); desenharAlcas(); montarPainel(); }
  function ordenar(d) { const i = camadas.findIndex((c) => c.id === sel), j = i + d; if (i < 0 || j < 0 || j >= camadas.length) return; const n = [...camadas]; [n[i], n[j]] = [n[j], n[i]]; camadas = n; gravarPonto(); pedir(); montarPainel(); }

  async function porDesenho({ imagemId: im, ideiaId: idI, titulo }) {
    let b; try { b = await garantir(im); } catch { b = null; }
    if (!vivo) return; if (!b) { avisar('Não consegui abrir a imagem desta ideia. Abra a ideia e troque a imagem.', { tipo: 'erro' }); return; }
    if (idI) nomesDeIdeia.set(idI, titulo);
    const tipo = M.diagnosticarImagem(b).tipo, c = M.novaCamada(im, { ideiaId: idI || null, recorte: M.sugerirRecorte(b), limiarFundo: tipo === 'foto' ? 0.3 : 0.15 });
    const a = M.aspectoDaCamada(c, b.width, b.height); c.escala = Math.min(0.42, (0.5 * P) / a);
    if (camadas.length) { c.x = 0.5; c.y = limitar(0.5 + camadas.length * 0.05, 0, 0.8); }
    camadas = [...camadas, c]; sel = c.id; gravarPonto(); pedir(); desenharAlcas();
    if (tipo === 'foto') ferramenta = 'fundo'; // o painel avisa e oferece o recorte
    montarPainel();
  }
  async function trocarDesenho({ imagemId: im, ideiaId: idI, titulo }) {
    const c = camada(); if (!c || c.imagemId === im) return;
    const b = await garantir(im).catch(() => null); if (!vivo || !camadas.includes(c)) return;
    if (!b) { avisar('Não consegui abrir a imagem desta ideia.', { tipo: 'erro' }); return; }
    if (idI) nomesDeIdeia.set(idI, titulo);
    const n = { ...c, imagemId: im, ideiaId: idI || null, recorte: M.sugerirRecorte(b), removerFundo: true, limiarFundo: M.diagnosticarImagem(b).tipo === 'foto' ? 0.3 : 0.15 };
    n.escala = limitar(c.escala * Math.sqrt(aspecto(c) / M.aspectoDaCamada(n, b.width, b.height)), 0.02, 4); // mesma área na pele
    camadas = camadas.map((x) => (x === c ? n : x)); gravarPonto(); pedir(); desenharAlcas();
  }

  // ---------- escolha de ideia
  async function desenhosDisponiveis(soFavoritas) {
    const l = (await db.ideias.listar()).filter((i) => i.imagemIds?.length && (!soFavoritas || i.favorita)).sort((a, b) => b.favorita - a.favorita || b.criadaEm - a.criadaEm);
    return l;
  }
  const emImagens = (l) => l.flatMap((i) => i.imagemIds.map((im, k) => ({ imagemId: im, ideiaId: i.id, titulo: i.titulo || 'Sem título', k, n: i.imagemIds.length })));

  async function escolherDesenho() {
    let todas; try { todas = await desenhosDisponiveis(false); } catch (e) { avisarErro(e); return; }
    let escolhido = null; const urlsF = gavetaDeUrls(), grade = h('div.sim-grade.sim-grade-ideias'), id = idUnico('sim');
    const f = abrirFolha({
      titulo: 'Escolher desenho', classe: 'sim-folha-ideias', conteudo: (fechar) => {
        const pegar = (d) => { escolhido = d; fechar(); };
        const mostrar = (t) => {
          const l = t.trim() ? buscar(todas, { texto: t, ordem: 'relevancia' }).itens : todas;
          trocar(grade, l.length ? emImagens(l).map((d) => { const im = h('img', { alt: '', decoding: 'async' }); db.imagens.obter(d.imagemId).then((x) => { if (x && grade.isConnected) im.src = urlsF.de(d.imagemId, x.mini || x.blob); }).catch(() => {}); return h('button.sim-cartao', { type: 'button', onclick: () => pegar(d) }, h('span.sim-cartao-img', null, im), h('span.sim-cartao-tit', null, d.titulo), d.n > 1 && h('span.sim-cartao-sub', null, `Imagem ${d.k + 1} de ${d.n}`)); })
            : h('p.sim-nota', null, todas.length ? 'Nenhuma ideia com imagem combina com essa busca.' : 'Nenhuma ideia com imagem ainda. Use uma imagem deste aparelho para começar; ela também vira uma ideia guardada.'));
        };
        const doAparelho = async () => {
          const arq = await escolherArquivo(false); if (!arq) return;
          try { const im = await db.guardarImagem(arq), i = await db.ideias.salvar({ titulo: 'Desenho do simulador', imagemIds: [im.id] }); pegar({ imagemId: im.id, ideiaId: i.id, titulo: i.titulo }); } catch (e) { avisarErro(e); }
        };
        const busca = todas.length > 0 && h('div.campo', null, h('label', { htmlFor: id }, 'Buscar nas ideias'), h('input', { type: 'search', id, autocomplete: 'off', placeholder: 'Ex.: caveira old school', oninput: atrasar((e) => mostrar(e.target.value), 120) }));
        mostrar('');
        return h('div.sim-form', null, busca, grade, botao('Usar imagem do aparelho', { icone: 'galeria', tipo: todas.length ? '' : 'primario', aoTocar: doAparelho }));
      },
    });
    await f.fechada; urlsF.soltarTudo();
    if (escolhido && vivo) await porDesenho(escolhido);
  }

  // ---------- painéis
  let controles = {};
  const pct = (campo, rotulo, dica, extra = {}) => controle({ rotulo, dica, valor: (camada()[campo] || 0) * 100, aoMexer: (v) => por({ [campo]: v / 100 }), aoSoltar: gravarPonto, ...extra });
  function atualizarControles() { const c = camada(); if (!c) return; for (const [k, el] of Object.entries(controles)) el.por(k === 'eixoCurvatura' ? c[k] / GRAU : (c[k] || 0) * 100); }
  function porCurvo(patch) { const plano = camada().curvatura < 0.01; por(plano ? { ...patch, curvatura: 0.4 } : patch); if (plano) controles.curvatura.por(40); }
  function trocarFerramenta(id) {
    if (gesto) return; ferramenta = id;
    if (id === 'curvar' && modoCurva === 'malha') garantirMalha();
    montarPainel(); desenharAlcas();
  }
  function garantirMalha() { const c = camada(); if (c && !c.malha) camadas = camadas.map((x) => (x === c ? { ...c, malha: M.novaMalha(4, 4) } : x)); }

  let versaoPainel = 0;
  function montarPainel() {
    const versao = ++versaoPainel, c = camada(); controles = {}; cursor.hidden = true;
    for (const b of barra.children) { const at = b.dataset.id === ferramenta; if (at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); b.disabled = !foto || (!c && b.dataset.id !== 'desenhos'); }
    raiz.dataset.ferramenta = ferramenta;
    if (!foto) { trocar(painel); return; }
    if (!c) ferramenta = 'desenhos';
    const linha = painel.querySelector('.sim-tira')?.scrollLeft || 0;
    painel.dataset.ferramenta = ferramenta;
    trocar(painel, PAINEIS[ferramenta](c, versao));
    const t = painel.querySelector('.sim-tira'); if (t) t.scrollLeft = linha;
  }
  const PAINEIS = {
    desenhos(c) {
      const i = camadas.indexOf(c);
      return [h('div.sim-tira', { role: 'group', 'aria-label': 'Desenhos na foto' },
        h('button.sim-mini.sim-mini-mais', { type: 'button', onclick: escolherDesenho }, ic('mais'), h('span', null, 'Desenho')),
        [...camadas].reverse().map((x, k) => h('button.sim-mini', { type: 'button', 'aria-pressed': String(x.id === sel), 'aria-label': `Desenho ${camadas.length - k}: ${nomesDeIdeia.get(x.ideiaId) || 'sem nome'}`, onclick: () => selecionar(x.id) }, miniatura(x.imagemId)))),
      c ? h('div.sim-linha-ic', null, btIcone('duplicar', 'Duplicar desenho', duplicar), btIcone('espelhar', 'Espelhar desenho', espelhar), btIcone('frente', 'Trazer para a frente', () => ordenar(1), { disabled: i >= camadas.length - 1 }), btIcone('tras', 'Mandar para trás', () => ordenar(-1), { disabled: i <= 0 }), btIcone('lixo', 'Tirar desenho da foto', tirar))
        : h('p.sim-nota', null, 'Escolha uma ideia para colocar sobre a foto.')];
    },
    tinta: (c) => [segmento('Cor da tinta', [['cor', 'Cores do desenho'], ['tinta', 'Preto e cinza']], c.modo, (v) => { por({ modo: v }, false); gravarPonto(); }),
      h('div.sim-duas', null, controles.opacidade = pct('opacidade', 'Intensidade'), controles.desbotado = pct('desbotado', 'Tempo de pele', 'De recém-feita a envelhecida: clareia, espalha e azula', { formato: (v) => (v < 12 ? 'recente' : v < 45 ? 'alguns anos' : v < 75 ? 'dez anos ou mais' : 'antiga') }))],
    fundo(c) {
      const tipo = bmp(c) ? M.diagnosticarImagem(bmp(c)).tipo : 'papel', id = idUnico('sim');
      const nota = { foto: 'Parece foto de pele: recorte só o desenho. Imagem em fundo branco funciona melhor.', escuro: 'Fundo escuro: o traço claro foi invertido para virar tinta.', transparente: 'Imagem já veio sem fundo.', papel: 'Papel reconhecido e retirado.' }[tipo];
      const chave = h('input', { type: 'checkbox', id, role: 'switch', checked: c.removerFundo, onchange: (e) => { por({ removerFundo: e.target.checked }, false); gravarPonto(); montarPainel(); } });
      return [h('p.sim-nota', { class: tipo === 'foto' ? 'sim-alerta' : '' }, nota),
        h('div.sim-duas', null, h('label.sim-chave', { htmlFor: id }, chave, h('span', null, 'Tirar o fundo')), h('button.sim-bt', { type: 'button', onclick: () => editorDeRecorte(c) }, ic('fundo', 18), c.recorte ? 'Refazer recorte' : 'Recortar')),
        c.removerFundo && (controles.limiarFundo = pct('limiarFundo', 'Limpeza do fundo', 'Aumente se sobrou papel ou pele; diminua se o traço fino sumiu'))];
    },
    curvar(c) {
      const seg = segmento('Tipo de ajuste', [['cilindro', 'Braço ou perna'], ['malha', 'Ponto a ponto']], modoCurva, (v) => { modoCurva = v; if (v === 'malha') garantirMalha(); montarPainel(); desenharAlcas(); });
      if (modoCurva === 'malha') {
        const n = c.malha?.cols || 4;
        return [seg, h('p.sim-nota', null, 'Arraste os pontos para acompanhar o corpo. Dois dedos aproximam a foto.'),
          h('div.sim-duas', null, segmento('Quantidade de pontos', [[3, '9'], [4, '16'], [5, '25']], n, (v) => { por({ malha: M.reamostrarMalha(c.malha && camada().malha, v, v) }, false); gravarPonto(); }), h('button.sim-bt', { type: 'button', onclick: () => { por({ malha: M.novaMalha(camada().malha.cols, camada().malha.linhas) }, false); gravarPonto(); } }, 'Alisar'))];
      }
      return [seg, h('div.sim-duas', null, controles.curvatura = pct('curvatura', 'Curvatura', 'Quanto o desenho abraça o braço ou a perna'),
        // sem curvatura estes três não fariam nada: mexer neles já curva o desenho
        controles.eixoCurvatura = controle({ rotulo: 'Direção', min: -90, max: 90, valor: c.eixoCurvatura / GRAU, formato: (v) => `${Math.round(v)}°`, aoMexer: (v) => porCurvo({ eixoCurvatura: v * GRAU }), aoSoltar: gravarPonto, dica: 'Alinhe com o osso do braço ou da perna' }),
        controles.ladoCurvatura = pct('ladoCurvatura', 'Virar para o lado', 'Gira o desenho em volta do membro', { min: -100, aoMexer: (v) => porCurvo({ ladoCurvatura: v / 100 }) }),
        controles.arcoCurvatura = pct('arcoCurvatura', 'Arco', 'Para fotos tiradas um pouco de cima ou de baixo', { min: -100, aoMexer: (v) => porCurvo({ arcoCurvatura: v / 100 }) }))];
    },
    borracha: (c) => [h('div.sim-duas.sim-duas-larga', null, segmento('Modo da borracha', [['apagar', 'Apagar'], ['devolver', 'Devolver']], pincel.modo, (v) => { pincel.modo = v; }), h('button.sim-bt', { type: 'button', disabled: !c.mascara, onclick: () => { por({ mascara: null }, false); gravarPonto(); montarPainel(); } }, 'Limpar')),
      h('div.sim-duas', null, controle({ rotulo: 'Tamanho', min: 1, max: 20, passo: 0.5, valor: pincel.tamanho * 100, formato: (v) => `${v.toLocaleString('pt-BR')}`, aoMexer: (v) => { pincel.tamanho = v / 100; moverCursor([0.5, 0.5]); }, aoSoltar: () => { cursor.hidden = true; } }), controle({ rotulo: 'Borda macia', valor: pincel.macia * 100, aoMexer: (v) => { pincel.macia = v / 100; } })),
      h('p.sim-nota', null, 'Esconda o desenho atrás de outra tatuagem ou da borda do corpo. Dois dedos aproximam.')],
    opcoes(c, versao) {
      const tira = h('div.sim-tira', { role: 'group', 'aria-label': 'Ideias para comparar' }), nome = h('p.sim-nota', { 'aria-live': 'polite' }, 'Mesma posição, outro desenho. Toque para trocar.');
      let itens = [], fav = opcoesFav, atual = c.imagemId;
      const passo = (d) => { if (!itens.length) return; const i = itens.findIndex((x) => x.imagemId === atual); escolher(itens[(i + d + itens.length) % itens.length]); };
      const escolher = async (d) => { atual = d.imagemId; pinta(); await trocarDesenho(d); };
      const pinta = () => { [...tira.children].forEach((b) => { const at = b.dataset.im === atual; b.setAttribute?.('aria-pressed', String(at)); if (at) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }); const d = itens.find((x) => x.imagemId === atual); if (d) nome.textContent = d.titulo; };
      const encher = async () => {
        let l = await desenhosDisponiveis(fav); if (versao !== versaoPainel) return;
        if (fav && !l.length) { fav = opcoesFav = false; seg.marcar('todas'); l = await desenhosDisponiveis(false); if (versao !== versaoPainel) return; }
        itens = emImagens(l); const orig = hist[0] && camada();
        if (orig && !itens.some((x) => x.imagemId === orig.imagemId)) itens.unshift({ imagemId: orig.imagemId, ideiaId: orig.ideiaId, titulo: nomesDeIdeia.get(orig.ideiaId) || 'Desenho atual' });
        trocar(tira, itens.map((d) => h('button.sim-mini', { type: 'button', dados: { im: d.imagemId }, 'aria-label': d.titulo, onclick: () => escolher(d) }, miniatura(d.imagemId)))); pinta();
      };
      const seg = segmento('Quais ideias', [['favoritas', 'Favoritas'], ['todas', 'Todas']], fav ? 'favoritas' : 'todas', (v) => { fav = opcoesFav = v === 'favoritas'; encher().catch(avisarErro); });
      encher().catch(avisarErro);
      return [h('div.sim-duas.sim-duas-larga', null, seg, h('div.sim-passos', null, btIcone('voltar', 'Opção anterior', () => passo(-1)), btIcone('seta', 'Próxima opção', () => passo(1)))), tira, nome];
    },
  };
  let opcoesFav = true;

  // ---------- recorte do desenho
  function editorDeRecorte(c) {
    const b = bmp(c); if (!b) return;
    let modo = 'laco', pts = c.recorte ? c.recorte.map((p) => [...p]) : null, desenhando = null;
    const tela = h('canvas'), prop = b.height / b.width, f = Math.min(1, 1200 / Math.max(b.width, b.height));
    tela.width = Math.round(b.width * f); tela.height = Math.round(b.height * f); tela.getContext('2d').drawImage(b, 0, 0, tela.width, tela.height);
    const svg = s('svg', { viewBox: `0 0 1000 ${1000 * prop}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }), folhaImg = h('div.sim-rec-img', { estilo: { '--sim-prop': 1 / prop } }, tela, svg), area = h('div.sim-rec-area', null, folhaImg);
    const aplicar = h('button.botao.primario', { type: 'button', onclick: () => fechar(true) }, 'Usar recorte');
    const pintar = () => {
      svg.replaceChildren(); aplicar.disabled = !pts || pts.length < 3 || !!desenhando; if (!pts || pts.length < 2) return;
      const d = pts.map(([u, v], i) => `${i ? 'L' : 'M'}${(u * 1000).toFixed(1)} ${(v * 1000 * prop).toFixed(1)}`).join('') + (desenhando && modo === 'laco' ? '' : 'Z');
      if (!desenhando || modo === 'retangulo') svg.append(s('path', { d: `M0 0H1000V${1000 * prop}H0Z${d}`, 'fill-rule': 'evenodd', class: 'sim-rec-fora' }));
      svg.append(s('path', { d, class: 'sim-contorno-fora' }), s('path', { d, class: 'sim-contorno' }));
    };
    const ponto = (e) => { const r = folhaImg.getBoundingClientRect(); return [limitar((e.clientX - r.left) / r.width, 0, 1), limitar((e.clientY - r.top) / r.height, 0, 1)]; };
    area.addEventListener('pointerdown', (e) => { if (desenhando) return; area.setPointerCapture(e.pointerId); desenhando = { id: e.pointerId, p: ponto(e), antes: pts }; pts = [desenhando.p]; pintar(); });
    area.addEventListener('pointermove', (e) => {
      if (!desenhando || desenhando.id !== e.pointerId) return; const p = ponto(e), q = desenhando.p;
      if (modo === 'retangulo') pts = [[q[0], q[1]], [p[0], q[1]], [p[0], p[1]], [q[0], p[1]]];
      else { const u = pts.at(-1); if (Math.hypot(p[0] - u[0], (p[1] - u[1]) * prop) > 0.006) pts.push(p); }
      pintar();
    });
    const fim = (e) => { if (!desenhando || desenhando.id !== e.pointerId) return; const l = M.limitesRecorte(pts), pequeno = pts.length < 3 || (l.u0 === 0 && l.u1 === 1 && l.v0 === 0 && l.v1 === 1 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.02); if (pequeno) pts = desenhando.antes; desenhando = null; pintar(); };
    area.addEventListener('pointerup', fim); area.addEventListener('pointercancel', fim);
    const dica = h('p.sim-nota'), textos = { laco: 'Contorne o desenho sem encostar no traço.', retangulo: 'Arraste de um canto ao outro do desenho.' }; dica.textContent = textos.laco;
    const el = h('div.sim-recorte', { role: 'dialog', 'aria-label': 'Recortar o desenho', tabIndex: -1 },
      h('header.sim-topo', null, btIcone('fechar', 'Cancelar recorte', () => fechar(false)), h('strong', null, 'Recortar o desenho')), area,
      h('div.sim-rec-pe', null, dica, segmento('Forma do recorte', [['laco', 'Laço'], ['retangulo', 'Retângulo']], modo, (v) => { modo = v; dica.textContent = textos[v]; }),
        h('div.sim-acoes', null, botao('Imagem inteira', { aoTocar: () => { pts = null; fechar(true); } }), aplicar)));
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') fechar(false); });
    const outros = [topo, palco, raiz.querySelector('.sim-lado')]; outros.forEach((o) => { o.inert = true; });
    raiz.append(el); el.focus(); pintar();
    let aberto = true; const soltar = empilhar(() => { if (aberto) recolher(false); }); // voltar do celular cancela só o recorte
    function fechar(ok) { if (!aberto) return; soltar(); recolher(ok); }
    function recolher(ok) {
      aberto = false;
      el.remove(); tela.width = 0; outros.forEach((o) => { o.inert = false; }); palco.focus({ preventScroll: true }); if (!ok || camada() !== c) return;
      // mantém o desenho no mesmo lugar da pele ao mudar a área usada
      const r0 = M.limitesRecorte(c.recorte), r1 = M.limitesRecorte(pts), m = M.mapeador({ ...c, malha: null, curvatura: 0 }, aspecto(c), P);
      const q = m(((r1.u0 + r1.u1) / 2 - r0.u0) / (r0.u1 - r0.u0), ((r1.v0 + r1.v1) / 2 - r0.v0) / (r0.v1 - r0.v0));
      por({ recorte: pts, x: limitar(q[0], 0, 1), y: limitar(q[1] / P, 0, 1), escala: limitar(Math.max((c.escala * (r1.u1 - r1.u0)) / (r0.u1 - r0.u0), !c.recorte && pts ? 0.24 : 0), 0.02, 4) }, false); gravarPonto(); montarPainel();
    }
  }

  // ---------- salvar, exportar, sair
  const tituloPadrao = () => { const n = nomesDeIdeia.get((camadas.find((c) => c.ideiaId) || {}).ideiaId); return `${n || 'Desenho'}, ${nomeParte(foto.parte).toLowerCase()}`; };
  async function montarRegistro(extra) {
    const arr = camadas, tela = document.createElement('canvas'); M.renderizar(tela, bmpFoto, arr, recursos, { qualidade: 800 });
    const previa = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.85)); tela.width = 0;
    const cs = []; for (const c of arr) cs.push({ ...c, mascara: c.mascara ? await M.mascaraParaBlob(c.mascara) : null });
    const p = arr.find((c) => c.ideiaId) || arr[0];
    return { fotoCorpoId: foto.id, ideiaId: p?.ideiaId || null, imagemId: p?.imagemId || null, camadas: cs, previa, ...extra };
  }
  let salvando = null;
  function salvar() { return (salvando ||= salvarDeFato().finally(() => { salvando = null; })); }
  async function salvarDeFato() {
    if (!camadas.length) return false;
    let titulo = simulacao?.titulo; const era = pos;
    if (!simulacao || simulacao.rascunho) { titulo = await pedirTexto({ titulo: 'Salvar simulação', rotulo: 'Nome', valor: titulo || tituloPadrao(), maximo: 80 }); if (!titulo) return false; }
    try {
      simulacao = await db.simulacoes.salvar({ ...(simulacao || {}), ...await montarRegistro({ titulo, rascunho: false }) });
      posSalva = era; if (rascunhoId && rascunhoId !== simulacao.id) { await db.simulacoes.apagar(rascunhoId).catch(() => {}); } rascunhoId = null;
      estadoDosBotoes(); return true;
    } catch (e) { avisarErro(e, { texto: 'Tentar de novo', fn: () => salvar() }); return false; }
  }
  /** Saída sem aviso (botão voltar, app em segundo plano): guarda como rascunho para não perder o trabalho. */
  async function guardarRascunho() {
    if (!sujo() || salvando || !bmpFoto) return;
    const id = rascunhoId || (simulacao?.rascunho ? simulacao.id : null);
    try { const r = await db.simulacoes.salvar(await montarRegistro({ ...(id ? { id } : {}), titulo: simulacao?.titulo || tituloPadrao(), rascunho: true })); rascunhoId = r.id; } catch (e) { console.error(e); }
  }
  const aoEsconder = () => { if (document.visibilityState === 'hidden') guardarRascunho(); };
  document.addEventListener('visibilitychange', aoEsconder);

  async function exportar() {
    if (!camadas.length) return;
    const id = idUnico('sim'), marca = h('input', { type: 'checkbox', id, checked: await db.ajustes.obter('simulador-marca', true).catch(() => true) });
    const gerar = async () => {
      db.ajustes.salvar('simulador-marca', marca.checked).catch(() => {});
      const t = document.createElement('canvas'); M.renderizar(t, bmpFoto, camadas, recursos, { qualidade: 'total' }); if (marca.checked) M.marcar(t);
      const b = await new Promise((ok, erro) => t.toBlob((x) => (x ? ok(x) : erro(new Error('sem png'))), 'image/png')); t.width = 0;
      const nome = `${(simulacao?.titulo || tituloPadrao()).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'simulacao'}.png`;
      return new File([b], nome, { type: 'image/png' });
    };
    let podeEnviar = false; try { podeEnviar = !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }) && matchMedia('(pointer: coarse)').matches; } catch { /* sem compartilhamento */ }
    abrirFolha({ titulo: 'Exportar imagem', classe: 'dialogo', conteudo: (fechar) => h('div.sim-form', null,
      h('p', null, `PNG de ${canvasTotal().join(' × ')} px, com a foto e os desenhos.`), h('label.sim-chave', { htmlFor: id }, marca, h('span', null, 'Marca discreta "simulação" no canto')),
      h('div.sim-acoes', null,
        podeEnviar && botao('Compartilhar', { aoTocar: async () => { try { await navigator.share({ files: [await gerar()] }); fechar(); } catch (e) { if (e?.name !== 'AbortError') avisarErro(e); } } }),
        botao('Baixar PNG', { icone: 'baixar', tipo: 'primario', aoTocar: async () => { try { const arq = await gerar(), u = URL.createObjectURL(arq), a = h('a', { href: u, download: arq.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); fechar(); } catch (e) { avisarErro(e); } } }))) });
  }
  const canvasTotal = () => [bmpFoto.width, bmpFoto.height];

  async function pedirSaida() {
    if (sujo()) {
      let r = null;
      const f = abrirFolha({ titulo: 'Salvar antes de sair?', classe: 'dialogo', conteudo: (fechar) => { const v = (x) => () => { r = x; fechar(); }; return h('div.sim-form', null, h('p', null, 'Há mudanças que ainda não foram salvas nesta simulação.'), h('div.sim-acoes', null, botao('Sair sem salvar', { aoTocar: v('sair') }), botao('Salvar e sair', { tipo: 'primario', aoTocar: v('salvar') }))); } });
      await f.fechada; if (!r) return;
      if (r === 'salvar' && !(await salvar())) return;
      if (r === 'sair') { posSalva = pos; if (rascunhoId) await db.simulacoes.apagar(rascunhoId).catch(() => {}); }
    }
    encerrar();
  }
  function encerrar() { if (saindo) return; saindo = true; raiz.remove(); sair(); aoFechar?.({ simulacaoId: simulacao?.id || null }); }
  const sair = aoSair(raiz, () => {
    const fim = () => { bmpFoto?.close?.(); for (const b of recursos.values()) b.close?.(); recursos.clear(); };
    const pend = saindo ? Promise.resolve() : guardarRascunho(); // usa os bitmaps antes de soltá-los
    vivo = false; pend.finally(fim);
    clearTimeout(tFim); cancelAnimationFrame(quadroPedido); ro.disconnect(); document.removeEventListener('visibilitychange', aoEsconder); document.documentElement.classList.remove('sim-aberto'); urls.soltarTudo();
  });
  const ro = new ResizeObserver(() => posicionar()); ro.observe(palco);

  // ---------- começo
  async function usarFoto(f) {
    const b = await M.abrirBitmap(f.blob); if (!vivo) { b.close?.(); return; }
    foto = f; bmpFoto = b; P = b.height / b.width; palco.querySelector('.sim-inicio')?.remove(); quadro.hidden = false; posicionar(); pedir(); montarPainel();
  }
  async function escolherFoto() {
    const l = (await db.fotosCorpo.listar()).sort((a, b) => b.criadaEm - a.criadaEm); if (!vivo) return;
    const pegar = async (f) => { try { await usarFoto(f); await depoisDaFoto(); } catch (e) { avisarErro(e); } };
    const nova = async () => { try { const f = await adicionarFoto(); if (f && vivo) await pegar(f); } catch (e) { avisarErro(e); } };
    palco.querySelector('.sim-inicio')?.remove();
    palco.append(h('div.sim-inicio', null, h('h2', null, l.length ? 'Em qual foto?' : 'Primeiro, uma foto'), !l.length && h('p', null, 'Tire ou escolha uma foto da parte do corpo onde a tatuagem ficaria. Ela fica só neste aparelho.'),
      l.length > 0 && h('div.sim-grade', null, l.map((f) => h('button.sim-cartao', { type: 'button', onclick: () => pegar(f) }, h('span.sim-cartao-img', null, h('img', { src: urls.de(`foto-${f.id}`, f.mini || f.blob), alt: '' })), h('span.sim-cartao-tit', null, f.titulo || nomeParte(f.parte)), f.titulo && h('span.sim-cartao-sub', null, nomeParte(f.parte))))),
      botao('Adicionar foto', { icone: 'mais', tipo: l.length ? '' : 'primario', aoTocar: nova })));
  }
  async function depoisDaFoto() {
    hist = []; pos = -1; marcarPonto(); posSalva = pos;
    if (ideiaId || imagemId) {
      const i = ideiaId ? await db.ideias.obter(ideiaId) : null, im = imagemId || i?.imagemIds?.[0];
      if (im) { await porDesenho({ imagemId: im, ideiaId: i?.id || null, titulo: i?.titulo || 'Sem título' }); hist = hist.slice(-1); pos = 0; posSalva = -1; estadoDosBotoes(); return; }
      if (i) avisar('Esta ideia ainda não tem imagem. Escolha outra ou adicione uma imagem a ela.');
    }
    palco.focus({ preventScroll: true }); await escolherDesenho();
  }
  estadoDosBotoes(); montarPainel();
  try {
    if (simulacaoId) {
      simulacao = await db.simulacoes.obter(simulacaoId); if (!simulacao) throw new db.ErroApp('invalido', 'Esta simulação não existe mais.');
      const f = await db.fotosCorpo.obter(simulacao.fotoCorpoId); if (!f) throw new db.ErroApp('invalido', 'A foto desta simulação foi apagada.');
      camadas = await Promise.all((simulacao.camadas || []).map(async (c) => ({ ...M.novaCamada(c.imagemId), ...c, mascara: c.mascara instanceof Blob ? await M.carregarMascara(c.mascara).catch(() => null) : null })));
      for (const i of await db.ideias.listar()) nomesDeIdeia.set(i.id, i.titulo || 'Sem título');
      sel = camadas.at(-1)?.id || null; await usarFoto(f); await garantirTodas(); marcarPonto(); posSalva = simulacao.rascunho ? -1 : pos; estadoDosBotoes(); montarPainel(); palco.focus({ preventScroll: true });
      if (camadas.some((c) => !recursos.has(c.imagemId))) avisar('Um dos desenhos desta simulação foi apagado e não aparece mais.');
    } else {
      const f = fotoCorpoId ? await db.fotosCorpo.obter(fotoCorpoId) : null;
      if (f) { await usarFoto(f); await depoisDaFoto(); } else await escolherFoto();
    }
  } catch (e) { avisarErro(e); if (vivo && !foto) { palco.append(h('div.sim-inicio', null, h('p.sim-erro', { role: 'alert' }, e?.name === 'ErroApp' ? e.message : 'Não consegui abrir o simulador.'), botao('Voltar', { aoTocar: encerrar }))); } }
  // destruir: a rota mudou por fora; guarda rascunho e não chama aoFechar
  return { fechar: pedirSaida, sujo, destruir() { raiz.remove(); sair(); } };
}
