// Ideias: o mural, os recortes por situação e coleção, e os avisos do que precisa de atenção.
import { h, botao, icone, trocar, plural, tamanhoLegivel } from './dom.js';
import { estado, ouvir, mudar, mini } from './estado.js';
import { GRUPOS } from './grupos.js';
import { criarMural } from './mural.js';
import { porConferir, emDuvida, confirmarIdeia } from './analise.js';
import { fila, ouvirFila, tentarDeNovo } from './fila.js';
import { pesados, ouvirPesados } from '../modelo.js';
import { avisar, avisarErro } from './avisos.js';
import { simbolo } from './simbolo.js';
import { lembreteDeBackup, adiarLembrete, exportarAgora } from './copias.js';

const visao = { recorte: 'todas', colecao: '', ordem: 'recentes' };
const ORDENS = {
  recentes: ['Mais recentes', (a, b) => b.criadaEm - a.criadaEm],
  antigas: ['Mais antigas', (a, b) => a.criadaEm - b.criadaEm],
  mexidas: ['Alteradas por último', (a, b) => b.atualizadaEm - a.atualizadaEm],
  titulo: ['Título, de A a Z', (a, b) => (a.titulo ? 0 : 1) - (b.titulo ? 0 : 1) || a.titulo.localeCompare(b.titulo, 'pt-BR')],
};

/** Usado por Ajustes para abrir o mural já recortado. */
export function recortar(r) { Object.assign(visao, { recorte: 'todas', colecao: '' }, r); }

export function linhaDaFila() {
  const barra = h('div.progresso', null, h('i'));
  const texto = h('p');
  const acao = h('span');
  const el = h('div.fila', { hidden: true }, texto, acao, barra);
  const pintar = () => {
    const { fase, feitas, total, preparo } = fila;
    el.hidden = fase === 'parada';
    el.classList.toggle('parou', fase === 'indisponivel');
    acao.replaceChildren();
    if (fase === 'preparando') {
      texto.textContent = pesados.total && pesados.feito < pesados.total
        ? `Baixando o reconhecimento de estilos, uma vez só: ${tamanhoLegivel(pesados.feito)} de ${tamanhoLegivel(pesados.total)}` : 'Preparando o reconhecimento de estilos';
      barra.firstChild.style.transform = `scaleX(${preparo})`;
    } else if (fase === 'analisando') {
      texto.textContent = total > 1 ? `Reconhecendo ${feitas + 1} de ${total}` : 'Reconhecendo o desenho';
      barra.firstChild.style.transform = `scaleX(${total ? (feitas + 0.4) / total : 0})`;
    } else if (fase === 'indisponivel') {
      texto.textContent = fila.erro?.codigo === 'sem-rede'
        ? `Falta internet para baixar o reconhecimento de estilos${pesados.feito ? ` (${tamanhoLegivel(pesados.feito)} de ${tamanhoLegivel(pesados.total)} já vieram)` : ''}. Suas ideias estão guardadas e eu continuo quando a rede voltar.`
        : 'O reconhecimento não abriu neste aparelho. Suas ideias estão guardadas; marque o estilo à mão ou tente de novo.';
      acao.append(botao('Tentar de novo', { tipo: 'texto', aoTocar: tentarDeNovo }));
    }
  };
  pintar();
  return { el, soltar: ouvirFila(pintar) };
}

function vazioInicial() {
  return h('section.primeiro', null,
    h('div.folha-flash', { 'aria-hidden': 'true' },
      simbolo({ tamanho: 168, tinta: '#fffaf0', contorno: 'var(--tinta)', fundo: 'var(--tinta)' }),
      h('span.moldura.m1'), h('span.moldura.m2'), h('span.moldura.m3')),
    h('div.primeiro-texto', null,
      h('h2', null, 'A parede está vazia'),
      h('p', null, 'Traga aquele print que está perdido na galeria. Eu reconheço o estilo, você corrige se eu errar, e a ideia fica fácil de achar.'),
      h('div.acoes', null,
        h('a.botao.primario', { href: '#/adicionar' }, icone('mais', 20), h('span', null, 'Adicionar a primeira ideia')),
        h('a.botao', { href: '#/ajustes?ver=backup' }, 'Tenho um backup')),
      h('p.nota', null, 'Tudo fica só neste aparelho.', notaSemRede())));
}

/** Só promete funcionar sem internet quando é verdade. */
export function notaSemRede() {
  const el = h('span');
  const pintar = () => {
    el.textContent = !pesados.total || pesados.pronto ? ' Funciona sem internet.'
      : pesados.adiado && !pesados.feito ? ` Com a economia de dados ligada, só baixo o reconhecimento de estilos (${tamanhoLegivel(pesados.total)}) quando você guardar a primeira imagem.`
      : ` ${pesados.erro ? 'Sem internet agora: o reconhecimento de estilos termina de baixar quando ela voltar' : 'Estou baixando o reconhecimento de estilos para funcionar sem internet'} (${tamanhoLegivel(pesados.feito)} de ${tamanhoLegivel(pesados.total)}).`;
  };
  pintar();
  const parar = ouvirPesados(() => { if (el.isConnected) pintar(); else parar(); });
  return el;
}

export function telaIdeias(raiz) {
  const mural = criarMural({ rotulo: 'Ideias guardadas' });
  const progresso = linhaDaFila();
  const recortes = h('div.recortes', { role: 'group', 'aria-label': 'Mostrar' });
  const contagem = h('p.contagem');
  const avisosEl = h('div.chamados');
  const lote = h('div.lote');
  const controles = h('div.controles');
  const sem = h('p.sem-itens', { hidden: true });
  const corpo = h('div.corpo-ideias');
  const topo = h('header.topo.marca', null, h('h1', { tabIndex: -1 }, 'Meu Flash'), contagem);
  let lembrete = null;

  const escolha = (rotulo, valor, opcoes, aoTrocar) => h('label.escolha', null, h('span.so-leitor', null, rotulo),
    h('select', { onchange: (e) => aoTrocar(e.target.value) }, opcoes.map(([v, t]) => h('option', { value: v, selected: v === valor }, t))), icone('abaixo', 16));

  function pintarControles() {
    trocar(controles,
      estado.colecoes.length > 0 && escolha('Coleção', visao.colecao, [['', 'Todas as coleções'], ...estado.colecoes.map((c) => [c.id, c.nome])], (v) => { visao.colecao = v; pintar(); }),
      escolha('Ordem', visao.ordem, Object.entries(ORDENS).map(([k, [t]]) => [k, t]), (v) => { visao.ordem = v; pintar(); }));
  }

  function chamado({ classe = '', imagens, texto, acao, href, aoTocar, aoDispensar }) {
    const miolo = [
      imagens?.length > 0 && h('span.pilha', { 'aria-hidden': 'true' }, imagens.map((u) => h('img', { src: u, alt: '' }))),
      h('span.chamado-texto', null, texto),
      h('span.chamado-acao', null, acao, icone('seta', 18)),
    ];
    return h('div.chamado', { class: classe }, href ? h('a', { href }, miolo) : h('button', { type: 'button', onclick: aoTocar }, miolo),
      aoDispensar && botao('', { icone: 'fechar', tipo: 'so-icone', rotulo: 'Agora não', aoTocar: aoDispensar }));
  }

  function pintarChamados() {
    const duvidas = estado.ideias.filter(emDuvida);
    trocar(avisosEl,
      duvidas.length > 0 && chamado({
        classe: 'duvida', href: '#/decidir', acao: 'Me ajuda a decidir',
        imagens: duvidas.slice(0, 3).map((i) => mini(i.imagemIds[0])?.url).filter(Boolean),
        texto: duvidas.length === 1 ? 'Fiquei em dúvida sobre 1 desenho' : `Fiquei em dúvida sobre ${duvidas.length} desenhos`,
      }),
      lembrete && chamado({
        texto: lembrete, acao: 'Salvar backup',
        aoTocar: async () => { if (await exportarAgora()) { lembrete = null; pintarChamados(); } },
        aoDispensar: () => { lembrete = null; adiarLembrete(); pintarChamados(); },
      }));
  }

  function pintar() {
    if (!estado.ideias.length) {
      contagem.textContent = '';
      trocar(corpo, progresso.el, vazioInicial());
      return;
    }
    contagem.textContent = plural(estado.ideias.length, 'ideia', 'ideias');
    if (mural.el.parentNode !== corpo) trocar(corpo, progresso.el, avisosEl, recortes, controles, lote, mural.el, sem);
    if (visao.colecao && !estado.colecoes.some((c) => c.id === visao.colecao)) visao.colecao = '';
    const naColecao = estado.ideias.filter((i) => !visao.colecao || i.colecoes.includes(visao.colecao));
    const conferir = naColecao.filter(porConferir);
    const opcoes = [
      ['todas', 'Todas', naColecao],
      ['conferir', 'Por conferir', conferir],
      ['favoritas', 'Favoritas', naColecao.filter((i) => i.favorita)],
      ...GRUPOS.situacoes.lista.map((x) => [x.id, x.nome, naColecao.filter((i) => i.situacao === x.id)]),
      // Recorte igual a "Todas" não ajuda ninguém.
    ].filter(([k, , l]) => k === 'todas' || k === visao.recorte || (l.length && (l.length < naColecao.length || k === 'conferir')));
    const foco = recortes.contains(document.activeElement) && document.activeElement.dataset.k;
    trocar(recortes, opcoes.map(([k, t, l]) => h('button', { type: 'button', class: 'recorte', dados: { k }, 'aria-pressed': String(visao.recorte === k), onclick: () => { visao.recorte = k; pintar(); } }, t, h('span.conta', null, String(l.length)))));
    if (foco) [...recortes.children].find((b) => b.dataset.k === foco)?.focus();
    const itens = [...opcoes.find(([k]) => k === visao.recorte)[2]].sort(ORDENS[visao.ordem][1]);
    trocar(lote, visao.recorte === 'conferir' && conferir.length > 0 && [
      h('p', null, 'Eu marquei estes estilos sozinho. Toque no sinal de certo de cada um, ou abra a ideia para corrigir. O que você confirma me ensina.'),
      conferir.length > 1 && botao(`Confirmar os ${conferir.length}`, { icone: 'certo', aoTocar: () => confirmarTodas(conferir) }),
    ]);
    lote.hidden = !lote.childNodes.length;
    mural.mostrar(itens);
    sem.hidden = itens.length > 0;
    if (!itens.length) sem.textContent = visao.recorte === 'conferir' ? 'Tudo conferido.' : 'Nenhuma ideia neste recorte.';
    pintarChamados();
  }

  async function confirmarTodas(lista) {
    const antes = lista.map((i) => ({ id: i.id, ia: i.ia }));
    try {
      for (const i of lista) await mudar(i.id, (o) => { confirmarIdeia(o); });
      avisar(`${lista.length} estilos confirmados.`, { acao: { texto: 'Desfazer', fn: async () => { for (const a of antes) await mudar(a.id, (o) => { o.ia = a.ia; }); } } });
    } catch (e) { avisarErro(e); }
  }

  raiz.append(topo, corpo);
  pintarControles();
  pintar();
  let semModelo = fila.fase === 'indisponivel';
  const pararFila = ouvirFila(() => { if ((fila.fase === 'indisponivel') !== semModelo) { semModelo = !semModelo; pintar(); } });
  const parar = ouvir(() => { pintar(); if (!controles.contains(document.activeElement)) pintarControles(); });
  lembreteDeBackup().then((t) => { lembrete = t; if (t && estado.ideias.length) pintarChamados(); }).catch(() => {});
  return () => { parar(); pararFila(); progresso.soltar(); mural.soltar(); };
}
