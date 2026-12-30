// "Me ajuda a decidir": um desenho por vez, os estilos em disputa lado a lado e o que diferencia um do outro.
import { h, botao, icone, trocar } from './dom.js';
import { estado, ouvir, ideia, mudar, mini } from './estado.js';
import { nome, nomeCurto, item, GRUPOS } from './grupos.js';
import { emDuvida, confirmarIdeia, adiarIdeia } from './analise.js';
import { abrirSeletor } from './seletor.js';
import { avisar, avisarErro } from './avisos.js';
import { voltar } from './nav.js';
import { reaprender } from './fila.js';
import { diferenca } from '../catalogo.js';
import * as db from '../db.js';

const LIMIAR_TATUAGEM = 0.5; // o mesmo que ia-nucleo.js usa para não dar certeza

export function candidatosDe(i) {
  const s = i.ia.sugestoes || {};
  const ids = [...(s.candidatos || []), ...(s.estilos || []).map((x) => x.id)];
  return [...new Set(ids)].filter((id) => item('estilos', id)).slice(0, Math.max(2, Math.min(3, s.candidatos?.length || 0)));
}

/** Pergunta e uma dica por estilo; com três candidatos a pergunta é a do par mais provável. */
export function montarPergunta(ids) {
  const d = ids.length > 1 ? diferenca(ids[0], ids[1]) : null;
  const dicas = {};
  if (d) { dicas[d.a.id] = d.a.dica; dicas[d.b.id] = d.b.dica; }
  return { pergunta: d?.pergunta || null, dicas };
}

/** Bloco com pergunta e opções; também aparece no detalhe da ideia. */
export function blocoDecisao(i, { aoEscolher, aoNaoSei = null }) {
  const ids = candidatosDe(i);
  const { pergunta, dicas } = montarPergunta(ids);
  return h('div.decisao', null,
    pergunta && h('p.pergunta', null, pergunta),
    h('div.candidatos', { role: 'group', 'aria-label': 'Estilos possíveis' }, ids.map((id) => h('button', { type: 'button', class: 'candidato', onclick: () => aoEscolher([id]) },
      h('strong', null, nome('estilos', id)),
      dicas[id] && h('span.dica', null, dicas[id]),
      h('span.como', null, item('estilos', id).comoReconhecer)))),
    h('div.acoes.decidir-acoes', null,
      botao(ids.length ? 'Outro estilo' : 'Escolher estilo', { aoTocar: () => abrirSeletor('estilos', { selecionados: [], varios: false, titulo: 'Qual é o estilo?', fecharAoEscolher: true, aoMudar: aoEscolher }) }),
      aoNaoSei && botao('Não sei', { aoTocar: aoNaoSei })),
    pareceOutraCoisa(i) && h('p.nota', null, 'Não tenho certeza de que isto seja uma tatuagem ou um desenho para tatuar. Pode responder mesmo assim.'));
}

/** Só um aviso: nada fica bloqueado por causa disto. */
const pareceOutraCoisa = (i) => typeof i.ia.sugestoes?.pTatuagem === 'number' && i.ia.sugestoes.pTatuagem < LIMIAR_TATUAGEM;

/** O que mais foi reconhecido, com cada item removível antes de confirmar. */
function tambemVi(i) {
  const extras = [...i.temas.map((id) => ['temas', id]), ...i.elementos.map((id) => ['elementos', id])];
  if (!extras.length) return null;
  return h('div.tambem', null, h('p', null, 'Também vi isto. Toque para tirar o que não tem:'),
    h('div.fichas', null, extras.map(([g, id]) => h('button', {
      type: 'button', class: 'ficha sugerida', 'aria-label': `Tirar ${nome(g, id)}`,
      onclick: () => mudar(i.id, (o) => { const c = GRUPOS[g].campo; o[c] = o[c].filter((x) => x !== id); }).catch(avisarErro),
    }, h('span', null, nome(g, id)), icone('fechar', 16)))));
}

export function telaDecidir(raiz) {
  const palco = h('div.palco-decidir');
  const passo = h('p.contagem');
  const falado = h('p.so-leitor', { role: 'status' });
  let atual = null;
  let feitas = 0;
  let url = null;
  let chave = '';

  const seguinte = () => estado.ideias.filter(emDuvida).sort((a, b) => a.criadaEm - b.criadaEm);
  const soltarUrl = () => { if (url) URL.revokeObjectURL(url); url = null; };

  // Um toque resolve e já mostra o próximo; o desfazer fica fixo no topo, sem cobrir as opções.
  let ultima = null;
  const desfazer = botao('Desfazer', { tipo: 'texto', hidden: true, aoTocar: async () => {
    const a = ultima;
    ultima = null;
    desfazer.hidden = true;
    if (!a) return;
    feitas -= 1;
    atual = a.id;
    await mudar(a.id, (o) => { o.estilos = a.estilos; o.ia = a.ia; }).catch(avisarErro);
  } });
  let ocupado = false;
  async function resolver(fn, texto) {
    if (ocupado || !atual) return;
    ocupado = true;
    const antes = ideia(atual);
    try {
      ultima = antes;
      feitas += 1;
      await mudar(antes.id, fn);
      desfazer.hidden = false;
      falado.textContent = texto;
    } catch (e) { feitas -= 1; ultima = null; avisarErro(e); } finally { ocupado = false; }
  }
  const aoTeclar = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || !/^[1-3]$/.test(e.key)) return;
    palco.querySelectorAll('.candidato')[e.key - 1]?.click();
  };
  addEventListener('keydown', aoTeclar);

  function pintar() {
    const restantes = seguinte();
    const i = restantes.find((x) => x.id === atual) || restantes[0];
    if (!i) {
      soltarUrl();
      atual = null;
      passo.textContent = '';
      chave = '';
      trocar(palco, h('div.fim', null, h('h2', { tabIndex: -1 }, feitas ? 'Tudo decidido' : 'Nenhuma dúvida agora'),
        h('p', null, feitas ? 'Cada resposta sua me deixa mais certeiro nos próximos desenhos parecidos.' : 'Quando eu ficar entre dois estilos, a pergunta aparece aqui.'),
        h('a.botao.primario', { href: '#/ideias' }, 'Voltar às ideias')));
      return;
    }
    const nova = `${i.id}|${i.temas}|${i.elementos}|${restantes.length}`;
    if (nova === chave) return;
    chave = nova;
    passo.textContent = restantes.length > 1 ? `Faltam ${restantes.length}` : 'Falta 1';
    const trocou = i.id !== atual;
    atual = i.id;
    const m = mini(i.imagemIds[0]);
    let img = palco.querySelector('.decidir-imagem');
    if (trocou || !img) {
      soltarUrl();
      const el = h('img', { src: m?.url, alt: i.titulo || 'Desenho em dúvida', width: m?.largura, height: m?.altura });
      img = h('a.decidir-imagem', { href: `#/ideia/${i.id}`, 'aria-label': 'Abrir a ideia' }, el);
      db.imagens.obter(i.imagemIds[0]).then((im) => { if (im && atual === i.id) { url = URL.createObjectURL(im.blob); el.src = url; } }).catch(() => {});
    }
    trocar(palco, img, h('div.decidir-lado', null,
      h('h2', { tabIndex: -1 }, 'Que estilo é este?'),
      blocoDecisao(i, {
        aoEscolher: (ids) => resolver((o) => { confirmarIdeia(o, ids); }, `${nomeCurto('estilos', ids[0])}. Anotado.`),
        aoNaoSei: () => resolver((o) => { adiarIdeia(o); }, 'Tudo bem, fica em aberto.'),
      }),
      tambemVi(i)));
    const prox = restantes.find((x) => x.id !== i.id);
    if (prox && mini(prox.imagemIds[0])) new Image().src = mini(prox.imagemIds[0]).url;
    if (trocou && feitas) { scrollTo(0, 0); palco.querySelector('h2').focus({ preventScroll: true }); }
  }

  raiz.append(h('header.topo', null, botao('', { icone: 'voltar', tipo: 'so-icone', rotulo: 'Voltar', aoTocar: () => voltar() }), h('h1', { tabIndex: -1 }, 'Me ajuda a decidir')), h('div.decidir-passo', null, passo, desfazer), falado, palco);
  pintar();
  const parar = ouvir(pintar);
  return () => {
    parar();
    atual = null; // uma leitura que chegue depois não cria mais endereço de imagem
    removeEventListener('keydown', aoTeclar);
    soltarUrl();
    if (feitas) reaprender().then((n) => { if (n) avisar(n === 1 ? 'Com o que você ensinou, resolvi mais 1 dúvida. Confira quando puder.' : `Com o que você ensinou, resolvi mais ${n} dúvidas. Confira quando puder.`); }).catch(() => {});
  };
}
