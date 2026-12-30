// Detalhe da ideia: ver grande, conferir o reconhecimento e editar tudo. Cada mudança é gravada na hora.
import * as db from '../db.js';
import * as ia from '../ia.js';
import { h, botao, icone, trocar, atrasar, aoSairDoApp, data, idUnico } from './dom.js';
import { estado, ouvir, ideia, mudar, mini, colecao, apagarIdeia, reterImagens } from './estado.js';
import { GRUPOS, nome, nomeCurto, valores, definir } from './grupos.js';
import { porConferir, estiloAberto, porAnalisar, escolherEstilos, ajustarImagens, temImagem } from './analise.js';
import { abrirSeletor, abrirColecoes } from './seletor.js';
import { criarColecao } from './adicionar.js';
import { blocoDecisao } from './decidir.js';
import { criarMural, descrever, confirmarSugestao, favoritar } from './mural.js';
import { abrirFolha } from './folha.js';
import { avisar, avisarErro } from './avisos.js';
import { ir, voltar } from './nav.js';
import { fila } from './fila.js';
import { vigiarTexto } from './diario.js';

/** Só http e https viram link; o resto fica como texto. */
export function linkSeguro(t) {
  const v = (t || '').trim();
  if (!v) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}

export function telaDetalhe(raiz, { id }) {
  let i = ideia(id);
  const topo = h('header.topo');
  const voltarBt = botao('', { icone: 'voltar', tipo: 'so-icone', rotulo: 'Voltar', aoTocar: () => voltar() });
  if (!i) {
    raiz.append(h('header.topo', null, voltarBt, h('h1', { tabIndex: -1 }, 'Ideia')),
      h('div.fim', null, h('h2', null, 'Esta ideia não existe mais'), h('p', null, 'Ela pode ter sido apagada.'), h('a.botao.primario', { href: '#/ideias' }, 'Ver as ideias')));
    return () => {};
  }

  let posicao = 0;
  let urlGrande = null;
  let idGrande = null;
  let apagada = false;
  const salvar = (fn) => mudar(id, fn).catch(avisarErro);

  // ---------- imagens
  const visor = h('section.visor', { 'aria-label': 'Imagens' });
  const entrada = h('input', {
    type: 'file', accept: 'image/*', multiple: true, class: 'so-leitor', tabIndex: -1, 'aria-hidden': 'true',
    onchange: async (e) => {
      const arqs = [...e.target.files];
      e.target.value = '';
      const primeira = i.imagemIds.length;
      let entrou = false;
      // Cada imagem entra na ideia assim que é gravada: fechar o app no meio não perde as que já foram.
      await db.segurarImagens(async () => {
        for (const a of arqs) {
          try {
            const { id: nova } = await db.guardarImagem(a);
            if (!entrou) posicao = primeira;
            entrou = true;
            await mudar(id, (o) => { ajustarImagens(o, [...o.imagemIds, nova]); });
          } catch (erro) { avisarErro(erro); }
        }
      });
    },
  });

  function mostrarGrande(img) {
    const im = i.imagemIds[posicao];
    if (idGrande === im && urlGrande) { img.src = urlGrande; return; }
    if (urlGrande) URL.revokeObjectURL(urlGrande);
    urlGrande = null;
    idGrande = im;
    db.imagens.obter(im).then((x) => {
      if (!x || idGrande !== im || !raiz.isConnected) return;
      urlGrande = URL.createObjectURL(x.blob);
      img.src = urlGrande;
    }).catch(() => {});
  }

  function ampliar() {
    abrirFolha({
      titulo: descrever(i), classe: 'cheia', semCabecalho: false,
      conteudo: () => {
        const img = h('img', { src: urlGrande || mini(i.imagemIds[posicao])?.url, alt: descrever(i) });
        const caixa = h('div.ampliada', { tabIndex: 0, 'aria-label': 'Imagem ampliada. Toque para aproximar.', onclick: () => caixa.classList.toggle('perto') }, img);
        return caixa;
      },
    });
  }

  function menuImagem() {
    const im = i.imagemIds[posicao];
    abrirFolha({
      titulo: 'Imagem',
      conteudo: (fechar) => h('div.menu', null,
        posicao > 0 && botao('Usar como capa', { icone: 'capa', aoTocar: async () => { await fechar(); posicao = 0; salvar((o) => { ajustarImagens(o, [im, ...o.imagemIds.filter((x) => x !== im)]); }); } }),
        botao('Adicionar imagens', { icone: 'mais', aoTocar: async () => { entrada.click(); fechar(); } }),
        botao('Tirar esta imagem', { icone: 'lixo', aoTocar: async () => {
          await fechar();
          // Trocar a capa também recolhe as sugestões que vieram dela: o desfazer devolve tudo.
          const { imagemIds, ia: iaAntes, estilos, temas, elementos, cor } = i;
          posicao = Math.max(0, posicao - 1);
          const soltar = reterImagens();
          if (!(await salvar((o) => { ajustarImagens(o, o.imagemIds.filter((x) => x !== im)); }))) { soltar(); return; }
          avisar('Imagem retirada.', {
            acao: { texto: 'Desfazer', fn: () => salvar((o) => { Object.assign(o, { imagemIds, ia: iaAntes, estilos, temas, elementos, cor }); }).finally(soltar) },
            aoExpirar: () => soltar().then(() => db.limparImagensSoltas([im])).catch(() => {}),
          });
        } })),
    });
  }

  let chaveVisor = '';
  function pintarVisor() {
    const chave = `${i.imagemIds.join()}|${posicao}`;
    if (chave === chaveVisor) return;
    chaveVisor = chave;
    if (!temImagem(i)) {
      trocar(visor, h('div.papel.grande', null, h('p.papel-titulo', null, i.titulo || i.notas.split('\n')[0] || 'Sem título')),
        botao('Adicionar imagem', { icone: 'galeria', aoTocar: () => entrada.click() }), entrada);
      return;
    }
    posicao = Math.min(posicao, i.imagemIds.length - 1);
    const m = mini(i.imagemIds[posicao]);
    const img = h('img', { src: m?.url, alt: descrever(i), width: m?.largura, height: m?.altura });
    trocar(visor,
      h('button', { type: 'button', class: 'visor-imagem', 'aria-label': 'Ampliar imagem', onclick: ampliar, estilo: { '--razao': m ? m.largura / m.altura : 1 } }, img),
      h('div.visor-barra', null,
        i.imagemIds.length > 1 && h('div.miniaturas', { role: 'group', 'aria-label': 'Outras imagens' }, i.imagemIds.map((x, k) => h('button', {
          type: 'button', 'aria-label': `Imagem ${k + 1} de ${i.imagemIds.length}`, 'aria-pressed': String(k === posicao), onclick: () => { posicao = k; pintarVisor(); visor.querySelectorAll('.miniaturas button')[k]?.focus(); },
        }, h('img', { src: mini(x)?.url, alt: '' })))),
        botao(i.imagemIds.length > 1 ? 'Imagem' : 'Mais imagens', { icone: i.imagemIds.length > 1 ? 'lapis' : 'mais', tipo: 'texto', aoTocar: () => (i.imagemIds.length > 1 ? menuImagem() : entrada.click()) }),
        i.imagemIds.length === 1 && botao('Tirar', { icone: 'lixo', tipo: 'texto', rotulo: 'Tirar esta imagem', aoTocar: menuImagem })),
      entrada);
    mostrarGrande(img);
  }

  // ---------- campos de texto, com gravação enquanto digita
  const pendentes = [];
  function campoTexto(chave, rotulo, { linhas, dica, max = 4000, modo, tipo = 'text', aoDigitar } = {}) {
    const idc = idUnico('det');
    const gravar = atrasar((v) => salvar((o) => { o[chave] = v; }), 450);
    pendentes.push(gravar);
    const el = h(linhas ? 'textarea' : 'input', {
      id: idc, value: i[chave], placeholder: dica, rows: linhas, type: linhas ? null : tipo, inputMode: modo, maxLength: max, autocomplete: 'off',
      oninput: (e) => { gravar(e.target.value); aoDigitar?.(e.target.value); }, onblur: () => gravar.agora(),
    });
    const caixa = h('div.campo', null, h('label', { htmlFor: idc }, rotulo), el);
    return { el, chave, caixa, atualizar() { if (document.activeElement !== el && el.value !== i[chave]) { el.value = i[chave]; aoDigitar?.(i[chave]); } } };
  }
  const titulo = campoTexto('titulo', 'Título', { dica: 'Dê um título', max: 120 });
  titulo.caixa.classList.add('campo-titulo');
  const notas = campoTexto('notas', 'Notas', { linhas: 4, dica: 'O que ela significa, o que mudar, quem indicou' });
  const tatuador = campoTexto('tatuador', 'Tatuador ou estúdio', { dica: 'Quem fez ou quem você quer que faça', max: 120 });
  const abrirLink = h('a.botao', { target: '_blank', rel: 'noopener noreferrer', hidden: true }, icone('link', 20), h('span', null, 'Abrir'));
  const avisoLink = h('p.dica-campo', { hidden: true }, 'Só consigo abrir endereços http ou https. O texto fica guardado mesmo assim.');
  const pintarLink = (v) => {
    const u = linkSeguro(v);
    abrirLink.hidden = !u;
    if (u) abrirLink.href = u; else abrirLink.removeAttribute('href');
    avisoLink.hidden = !!u || !v.trim();
  };
  const link = campoTexto('link', 'Link de origem', { dica: 'https://', max: 2000, modo: 'url', tipo: 'url', aoDigitar: pintarLink });
  link.caixa.append(h('div.com-botao', null, link.el, abrirLink), avisoLink);
  pintarLink(i.link);
  const textos = [titulo, notas, tatuador, link];

  // ---------- reconhecimento
  const reconhecimento = h('div.reconhecimento');
  function pintarReconhecimento() {
    if (porConferir(i) && i.estilos.length) {
      trocar(reconhecimento, h('div.caixa-conferir', null,
        h('p', null, h('strong', null, `Reconheci como ${i.estilos.map((x) => nomeCurto('estilos', x)).join(' e ')}. `), 'O que está tracejado é sugestão minha.'),
        h('div.acoes', null,
          botao('Está certo', { icone: 'certo', tipo: 'primario', aoTocar: () => confirmarSugestao(i) }),
          botao('Corrigir estilo', { aoTocar: () => editar('estilos') }))));
    } else if (estiloAberto(i) && i.ia.sugestoes && !i.estilos.length) {
      trocar(reconhecimento, h('div.caixa-conferir.enxuta', null, h('h2', null, 'Que estilo é este?'), blocoDecisao(i, { aoEscolher: (v) => salvar((o) => { escolherEstilos(o, v); }) })));
    } else if (porAnalisar(i) && i.ia.estado === 'pendente' && fila.fase !== 'indisponivel') {
      trocar(reconhecimento, h('p.nota', null, 'Reconhecendo o desenho. Pode continuar editando.'));
    } else trocar(reconhecimento);
    reconhecimento.hidden = !reconhecimento.childNodes.length;
  }

  // ---------- propriedades
  const propriedades = h('div.propriedades');
  function ehSugestao(grupo, v) {
    if (i.ia.estado === 'confirmada' || !i.ia.sugestoes) return false;
    const s = i.ia.sugestoes;
    return grupo === 'cores' ? s.cor?.id === v : (s[grupo] || []).some((x) => x.id === v);
  }
  function editar(grupo) {
    abrirSeletor(grupo, {
      selecionados: valores(i, grupo), titulo: GRUPOS[grupo].plural,
      aoMudar: (v) => salvar((o) => { if (grupo === 'estilos') escolherEstilos(o, v); else definir(o, grupo, v); }),
    });
  }
  function linha(grupo) {
    const vs = valores(i, grupo);
    return h('div.propriedade', { dados: { grupo } }, h('span.rotulo', null, vs.length > 1 ? GRUPOS[grupo].plural : GRUPOS[grupo].nome),
      h('button', { type: 'button', class: 'propriedade-valor', 'aria-label': `${GRUPOS[grupo].nome}: ${vs.map((v) => nome(grupo, v)).join(', ') || 'nada marcado'}. Editar`, onclick: () => editar(grupo) },
        vs.length ? vs.map((v) => h('span.etiqueta', { class: ehSugestao(grupo, v) ? 'sugerida' : '' }, nome(grupo, v))) : h('span.vazio', null, 'Marcar'), icone('lapis', 16)));
  }
  function pintarPropriedades() {
    const foco = document.activeElement?.closest?.('.propriedade')?.dataset.grupo;
    const cols = i.colecoes.map(colecao).filter(Boolean);
    trocar(propriedades,
      h('div.propriedade.situacao', { dados: { grupo: 'situacoes' } }, h('span.rotulo', { id: 'det-sit' }, 'Situação'),
        h('div.segmentos', { role: 'group', 'aria-labelledby': 'det-sit' }, GRUPOS.situacoes.lista.map((x) => h('button', { type: 'button', 'aria-pressed': String(i.situacao === x.id), onclick: () => salvar((o) => { o.situacao = x.id; }) }, x.nome)))),
      ['estilos', 'temas', 'elementos', 'cores', 'partes', 'tamanhos'].map(linha),
      h('div.propriedade', { dados: { grupo: 'colecoes' } }, h('span.rotulo', null, 'Coleções'),
        h('button', { type: 'button', class: 'propriedade-valor', 'aria-label': `Coleções: ${cols.map((c) => c.nome).join(', ') || 'nenhuma'}. Editar`, onclick: () => abrirColecoes({ selecionadas: i.colecoes, colecoes: estado.colecoes, aoCriar: criarColecao, aoMudar: (v) => salvar((o) => { o.colecoes = v; }) }) },
          cols.length ? cols.map((c) => h('span.etiqueta', null, c.nome)) : h('span.vazio', null, 'Marcar'), icone('lapis', 16))));
    if (foco) propriedades.querySelector(`[data-grupo="${foco}"] button[aria-pressed="true"], [data-grupo="${foco}"] button`)?.focus({ preventScroll: true });
  }

  // ---------- parecidas
  const mural = criarMural({ simples: true, rotulo: 'Parecidas com esta', larguraAlvo: 150 });
  const parecidas = h('section.parecidas', { hidden: true }, h('h2', null, 'Parecidas com esta'), mural.el);
  function pintarParecidas() {
    if (!i.ia.vetor) { parecidas.hidden = true; return; }
    const outras = estado.ideias.filter((x) => x.id !== id && x.ia.vetor);
    const r = ia.semelhantes(i.ia.vetor, outras, 6);
    parecidas.hidden = !r.length;
    mural.mostrar(r.map((x) => x.ideia));
  }

  // ---------- topo e ações
  const fav = botao('', { icone: 'coracao', tipo: 'so-icone favorita', aoTocar: () => favoritar(i) });
  const rodapeDatas = h('p.nota');
  function pintarTopo() {
    fav.setAttribute('aria-pressed', String(i.favorita));
    fav.setAttribute('aria-label', i.favorita ? 'Tirar das favoritas' : 'Favoritar');
    fav.title = fav.getAttribute('aria-label');
    rodapeDatas.textContent = `Guardada em ${data(i.criadaEm)}${data(i.atualizadaEm) !== data(i.criadaEm) ? `, alterada em ${data(i.atualizadaEm)}` : ''}.`;
  }

  async function apagar() {
    await Promise.all(pendentes.map((p) => p.agora()));
    apagada = true;
    try {
      const { desfazer, limpar } = await apagarIdeia(id);
      avisar('Ideia apagada.', { acao: { texto: 'Desfazer', fn: () => desfazer().catch(avisarErro) }, duracao: 9000, aoExpirar: () => limpar().catch(() => {}) });
      voltar();
    } catch (e) { apagada = false; avisarErro(e); }
  }
  const simular = botao('Simular no meu corpo', { icone: 'corpo', tipo: 'primario largo', aoTocar: () => ir(`/simular?ideia=${encodeURIComponent(id)}${i.imagemIds[posicao] ? `&imagem=${encodeURIComponent(i.imagemIds[posicao])}` : ''}`) });

  trocar(topo, voltarBt, h('h1.so-leitor', { tabIndex: -1 }, descrever(i)), h('span.empurra'), fav,
    botao('', { icone: 'lixo', tipo: 'so-icone', rotulo: 'Apagar ideia', aoTocar: apagar }));
  raiz.append(topo, h('div.detalhe', null, visor,
    h('div.ficha-tecnica', null, titulo.caixa, reconhecimento, simular, propriedades, h('div.campos', null, notas.caixa, tatuador.caixa, link.caixa), rodapeDatas)),
  parecidas);

  function pintar() {
    const nova = ideia(id);
    if (!nova) { if (!apagada && raiz.isConnected) voltar(); return; }
    i = nova;
    simular.hidden = !temImagem(i);
    pintarVisor();
    textos.forEach((t) => t.atualizar());
    pintarReconhecimento();
    pintarPropriedades();
    pintarTopo();
    pintarParecidas();
  }
  pintar();
  const parar = ouvir(pintar);
  const pararSaida = aoSairDoApp(() => pendentes.forEach((p) => p.agora()));
  const pararDiario = vigiarTexto(() => {
    const campos = Object.fromEntries(textos.filter((t) => t.el.value !== i[t.chave]).map((t) => [t.chave, t.el.value]));
    return Object.keys(campos).length && !apagada ? { ideia: id, campos } : null;
  });
  return () => {
    pendentes.forEach((p) => p.agora());
    pararSaida();
    pararDiario();
    parar();
    mural.soltar();
    if (urlGrande) URL.revokeObjectURL(urlGrande);
  };
}
