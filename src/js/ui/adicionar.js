// Adicionar: várias imagens ou só texto. Guarda na hora; o reconhecimento vem depois, em fila.
import * as db from '../db.js';
import { h, botao, icone, trocar, plural, atrasar, aoSairDoApp } from './dom.js';
import { estado, incluir, colecao, ideia, mudar } from './estado.js';
import { GRUPOS, nome, nomeCurto } from './grupos.js';
import { abrirSeletor, abrirColecoes, ficha } from './seletor.js';
import { avisar, avisarErro } from './avisos.js';
import { ir, voltar } from './nav.js';
import { vigiarTexto } from './diario.js';

const LIMITE = 60;
const vazio = () => ({ titulo: '', notas: '', link: '', estilos: [], partes: [], situacao: 'ideia', colecoes: [], modo: 'separadas' });
// O rascunho vive fora da tela: sair e voltar não perde nada; o texto também vai para o banco.
let rascunho = vazio();
let arquivos = []; // { arquivo, url, guardado } guardado: chave da cópia provisória, se houver
let grupo = null; // ideia que está recebendo "todas na mesma"; continua a mesma se faltar espaço no meio
let recuperacao = null;
let repintar = null;
let guardando = false;

const persistir = atrasar(() => {
  const temTexto = rascunho.titulo || rascunho.notas || rascunho.link;
  return db.ajustes.salvar('rascunho', temTexto ? rascunho : null).catch(() => {});
}, 500);

vigiarTexto(() => (!guardando && (rascunho.titulo || rascunho.notas || rascunho.link) ? { rascunho } : null));

/** Uma vez por abertura: devolve o texto que ficou por guardar, antes que algo novo o substitua. */
const recuperar = () => (recuperacao ||= db.ajustes.obter('rascunho').then((r) => {
  if (r && !(rascunho.titulo || rascunho.notas || rascunho.link)) rascunho = { ...vazio(), ...r, modo: rascunho.modo };
}).catch(() => {}));

const ehImagem = (f) => f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif|bmp|svg|hei[cf])$/i.test(f.name || ''));

// Foto da câmera, imagem colada e compartilhada podem não existir em mais lugar nenhum: até virarem ideia,
// ficam também no depósito do service worker, que sobrevive a fechar o app.
const DEPOSITO = 'mf-compartilhado';
const noDeposito = (n) => new URL(`./recebido/${n}`, location.href.split('#')[0]).href;
let serieDeposito = 0;
async function depositar(a) {
  try {
    const chave = noDeposito(`${Date.now()}-${serieDeposito++}`);
    a.guardado = chave;
    await (await caches.open(DEPOSITO)).put(chave, new Response(a.arquivo, { headers: { 'content-type': a.arquivo.type || 'image/jpeg' } }));
    if (!arquivos.includes(a)) retirar(a); // já foi tirada ou guardada enquanto gravava
  } catch { a.guardado = null; /* file:// ou sem espaço: segue só na memória */ }
}
function retirar(a) {
  URL.revokeObjectURL(a.url);
  if (a.guardado) caches.open(DEPOSITO).then((c) => c.delete(a.guardado)).catch(() => {});
}

/** Recebe arquivos de qualquer origem (galeria, câmera, colar, arrastar, compartilhar). unicos: guarda cópia provisória. */
export function receberArquivos(lista, { unicos = false, guardados = [] } = {}) {
  const todos = [...lista];
  const imgs = todos.filter(ehImagem);
  if (!imgs.length) {
    if (todos.length) avisar('Só consigo guardar imagens. Este arquivo é de outro tipo.', { tipo: 'erro' });
    return 0;
  }
  const cabem = imgs.slice(0, LIMITE - arquivos.length);
  const novos = cabem.map((arquivo) => ({ arquivo, url: URL.createObjectURL(arquivo), guardado: guardados[todos.indexOf(arquivo)] || null }));
  arquivos.push(...novos);
  if (unicos && globalThis.caches) novos.forEach(depositar);
  if (cabem.length < imgs.length) avisar(`Guardo até ${LIMITE} imagens por vez. As outras ${imgs.length - cabem.length} ficaram de fora.`, { tipo: 'erro' });
  repintar?.();
  return cabem.length;
}

export function receberTexto({ titulo = '', texto = '', url = '' }) {
  const achado = url || (texto.match(/https?:\/\/\S+/) || [''])[0];
  const sobras = [texto.replace(achado, '').trim()];
  if (titulo && !rascunho.titulo) rascunho.titulo = titulo.slice(0, 120); else sobras.unshift(titulo);
  if (achado && !rascunho.link) rascunho.link = achado; else sobras.push(achado);
  // O que não coube no campo próprio, porque já havia rascunho, vai para as notas.
  const novas = sobras.filter((x) => x && ![rascunho.titulo, rascunho.link].includes(x) && !rascunho.notas.includes(x));
  if (novas.length) rascunho.notas = [rascunho.notas, ...novas].filter(Boolean).join('\n');
  persistir();
  repintar?.();
}

/** Traz o que o service worker guardou de um compartilhamento do Android, ou o que ficou esperando de outra vez. */
export async function receberCompartilhado() {
  if (!globalThis.caches || !(await caches.has(DEPOSITO).catch(() => false))) return 0;
  try {
    await recuperar();
    const c = await caches.open(DEPOSITO);
    const imgs = [];
    const chaves = [];
    for (const k of await c.keys()) {
      const r = await c.match(k);
      if (new URL(k.url).pathname.endsWith('/texto')) {
        receberTexto(await r.json());
        await persistir.agora();
        await c.delete(k);
      } else if (!arquivos.some((a) => a.guardado === k.url)) { imgs.push(await r.blob()); chaves.push(k.url); }
    }
    return imgs.length ? receberArquivos(imgs, { guardados: chaves }) : 0;
  } catch (e) { console.warn(e); return 0; }
}

function limpar() {
  arquivos.forEach(retirar);
  arquivos = [];
  grupo = null;
  rascunho = vazio();
  persistir();
  persistir.agora();
}

async function guardar(aoProgredir) {
  const base = {
    titulo: rascunho.titulo.trim(), notas: rascunho.notas.trim(), link: rascunho.link.trim(),
    estilos: rascunho.estilos, partes: rascunho.partes, situacao: rascunho.situacao, colecoes: rascunho.colecoes,
  };
  const comIa = (imagemIds) => ({
    ...base, imagemIds,
    ia: { estado: !imagemIds.length ? 'sem-imagem' : base.estilos.length ? 'confirmada' : 'pendente', sugestoes: null, vetor: null },
  });
  const criadas = [];
  const falhas = [];
  const juntas = rascunho.modo === 'juntas' && (arquivos.length > 1 || grupo);
  let k = 0;
  let a;
  // A lista é relida a cada volta: o que chegar durante a gravação entra também.
  while ((a = arquivos.find((x) => !falhas.some((f) => f.item === x)))) {
    k += 1;
    aoProgredir(k, k + arquivos.length - falhas.length - 1);
    try {
      const im = await db.guardarImagem(a.arquivo);
      // Cada imagem entra na ideia assim que é gravada: fechar o app no meio não perde as que já foram.
      if (!juntas) criadas.push(await incluir({ ...comIa([im.id]), criadaEm: Date.now() }));
      else {
        const na = grupo && await mudar(grupo, (o) => { o.imagemIds = [...o.imagemIds, im.id]; });
        if (!na) { const nova = await incluir(comIa([im.id])); grupo = nova.id; criadas.push(nova); }
      }
    } catch (e) {
      if (e.codigo !== 'imagem-ilegivel') {
        // Sem espaço ou sem banco: para aqui, mantendo na tela tudo que ainda não foi guardado.
        e.guardadas = k - 1 - falhas.length;
        throw e;
      }
      falhas.push({ item: a, erro: e });
      continue;
    }
    arquivos = arquivos.filter((x) => x !== a);
    retirar(a);
  }
  if (!k) criadas.push(await incluir(comIa([])));
  if (juntas && !criadas.length && ideia(grupo)) criadas.push(ideia(grupo));
  return { criadas, falhas };
}

export function telaAdicionar(raiz) {
  if (!recuperacao) recuperar().then(() => repintar?.());

  const entrada = (props) => h('input', { type: 'file', accept: 'image/*', class: 'so-leitor', tabIndex: -1, 'aria-hidden': 'true', onchange: (e) => { receberArquivos(e.target.files, { unicos: !!props.capture }); e.target.value = ''; }, ...props });
  const galeria = entrada({ multiple: true, id: 'entrada-galeria' });
  const camera = entrada({ capture: 'environment', id: 'entrada-camera' });
  const podeColar = !!navigator.clipboard?.read;

  const area = h('section.recebe', { 'aria-label': 'Imagens' });
  const campos = h('div.campos');
  const pe = h('div.guardar-pe');
  const enviar = botao('Guardar', { tipo: 'primario largo', aoTocar: () => aoGuardar() });

  const abrirGaleria = () => galeria.click();
  const origens = (compacto) => h('div.origens', { class: compacto ? 'compacta' : '' },
    botao(compacto ? 'Mais' : 'Escolher imagens', { icone: 'galeria', tipo: compacto ? '' : 'primario', aoTocar: abrirGaleria }),
    botao('Câmera', { icone: 'camera', aoTocar: () => camera.click() }),
    podeColar && botao('Colar', { icone: 'colar', aoTocar: colar }));

  async function colar() {
    try {
      const itens = await navigator.clipboard.read();
      const blobs = [];
      for (const it of itens) { const t = it.types.find((x) => x.startsWith('image/')); if (t) blobs.push(await it.getType(t)); }
      if (blobs.length) return void receberArquivos(blobs, { unicos: true });
      const t = await navigator.clipboard.readText().catch(() => '');
      if (t) receberTexto({ texto: t }); else avisar('Não há imagem copiada. Copie uma e toque em Colar de novo.');
    } catch {
      avisar('O navegador não liberou a área de transferência. Use Escolher imagens.', { tipo: 'erro' });
    }
  }

  function pintarArea() {
    if (!arquivos.length) {
      trocar(area,
        h('div.solta', null,
          h('p.solta-titulo', null, 'Print, foto, desenho'),
          h('p', null, matchMedia('(pointer: fine)').matches ? 'Arraste para cá, cole com Ctrl+V ou escolha do aparelho.' : 'Escolha quantas quiser. O estilo eu descubro depois.'),
          origens(false)));
      return;
    }
    trocar(area,
      h('ul.tiras', { 'aria-label': plural(arquivos.length, 'imagem escolhida', 'imagens escolhidas') }, arquivos.map((a, k) => h('li', null,
        h('img', { src: a.url, alt: `Imagem ${k + 1}`, onerror: (e) => { e.target.closest('li').classList.add('ilegivel'); } }),
        botao('', { icone: 'fechar', tipo: 'so-icone', rotulo: `Tirar imagem ${k + 1}`, aoTocar: () => { arquivos = arquivos.filter((x) => x !== a); retirar(a); if (!arquivos.length) grupo = null; pintarTudo(); } })))),
      origens(true),
      arquivos.length > 1 && h('fieldset.modos', null, h('legend', null, `Como guardo estas ${arquivos.length} imagens?`),
        [['separadas', 'Uma ideia para cada', 'Desenhos diferentes'], ['juntas', 'Todas na mesma ideia', 'Referências de uma só tatuagem']].map(([v, t, d]) => h('label.modo', null,
          h('input', { type: 'radio', name: 'modo', value: v, checked: rascunho.modo === v, onchange: () => { rascunho.modo = v; pintarPe(); } }),
          h('span', null, h('strong', null, t), h('span', null, d))))));
  }

  const resumo = (grupo) => rascunho[grupo].map((id) => nomeCurto(grupo, id)).join(', ');
  function linha(rotulo, valor, aoTocar) {
    return h('button', { type: 'button', class: 'linha-opcao', onclick: aoTocar }, h('span', null, rotulo), h('span.valor', { class: valor ? '' : 'vazio' }, valor || 'Marcar'), icone('seta', 18));
  }

  function pintarCampos() {
    const so = !arquivos.length;
    const campo = (chave, rotulo, extra = {}) => {
      const id = `add-${chave}`;
      const Tag = extra.linhas ? 'textarea' : 'input';
      return h('div.campo', null, h('label', { htmlFor: id }, rotulo),
        h(Tag, { id, value: rascunho[chave], placeholder: extra.dica, rows: extra.linhas, type: extra.linhas ? null : extra.tipo || 'text', inputMode: extra.modo, autocomplete: 'off', maxLength: extra.max || 4000,
          oninput: (e) => { rascunho[chave] = e.target.value; persistir(); pintarPe(); } }));
    };
    trocar(campos,
      h('h2', null, so ? 'Ou escreva a ideia' : 'Se quiser, já anote'),
      campo('titulo', 'Título', { dica: so ? 'Andorinha para a vó' : 'Pode ficar sem', max: 120 }),
      campo('notas', 'Notas', { linhas: so ? 4 : 3, dica: 'O que ela significa, o que mudar, quem indicou' }),
      campo('link', 'Link de origem', { tipo: 'url', modo: 'url', dica: 'https://', max: 2000 }),
      h('div.linhas-opcoes', null,
        !so && linha('Estilo', resumo('estilos') || 'Eu descubro', () => abrirSeletor('estilos', { selecionados: rascunho.estilos, aoMudar: (v) => { rascunho.estilos = v; pintarCampos(); } })),
        linha('Parte do corpo', resumo('partes'), () => abrirSeletor('partes', { selecionados: rascunho.partes, aoMudar: (v) => { rascunho.partes = v; pintarCampos(); } })),
        linha('Coleções', rascunho.colecoes.map((id) => colecao(id)?.nome).filter(Boolean).join(', '), () => abrirColecoes({
          selecionadas: rascunho.colecoes, colecoes: estado.colecoes, aoCriar: (n) => criarColecao(n), aoMudar: (v) => { rascunho.colecoes = v; pintarCampos(); },
        }))),
      h('div.campo', null, h('span.rotulo', { id: 'rot-situacao' }, 'Situação'),
        h('div.fichas', { role: 'group', 'aria-labelledby': 'rot-situacao' }, GRUPOS.situacoes.lista.map((x) => ficha(nome('situacoes', x.id), { ligada: rascunho.situacao === x.id, aoTocar: () => { rascunho.situacao = x.id; pintarCampos(); } })))));
  }

  function pintarPe() {
    if (guardando) return;
    const n = arquivos.length;
    const pode = n > 0 || !!(rascunho.titulo.trim() || rascunho.notas.trim());
    enviar.disabled = !pode;
    enviar.querySelector('span').textContent = n > 1 && rascunho.modo === 'separadas' ? `Guardar ${n} ideias` : 'Guardar ideia';
  }

  // Enquanto grava, a tela fica parada: nada digitado ou tirado nesse meio se perde.
  function pintarTudo() { pintarArea(); pintarCampos(); area.inert = campos.inert = guardando; enviar.disabled = guardando; pintarPe(); }

  async function aoGuardar() {
    if (guardando) return;
    guardando = true;
    area.inert = campos.inert = enviar.disabled = true;
    const rotulo = enviar.querySelector('span');
    try {
      const { criadas, falhas } = await db.segurarImagens(() => guardar((k, n) => { rotulo.textContent = n > 1 ? `Guardando ${k} de ${n}…` : 'Guardando…'; }));
      guardando = false;
      if (falhas.length) {
        repintar?.();
        avisar(`${criadas.length ? `${plural(criadas.length, 'ideia guardada', 'ideias guardadas')}. ` : ''}${falhas.length > 1 ? `${falhas.length} imagens não abriram e continuam aqui. ` : ''}${falhas[0].erro.message}`, { tipo: 'erro', duracao: 15000 });
        return;
      }
      limpar();
      repintar?.();
      await db.ajustes.obter('persistente').then(async (p) => {
        if (p == null && navigator.storage?.persist) db.ajustes.salvar('persistente', await navigator.storage.persist());
      }).catch(() => {});
      const comImagem = criadas.some((c) => c.imagemIds.length && !c.estilos.length);
      avisar(`${plural(criadas.length, 'ideia guardada', 'ideias guardadas')}.${comImagem ? ' Vou reconhecer o estilo em seguida.' : ''}`,
        criadas.length === 1 ? { acao: { texto: 'Abrir', fn: () => ir(`/ideia/${criadas[0].id}`) } } : {});
      if (raiz.isConnected) ir('/ideias', { substituir: true });
    } catch (e) {
      guardando = false;
      repintar?.();
      if (e.guardadas) e.message = `${plural(e.guardadas, 'imagem foi guardada', 'imagens foram guardadas')}; as outras continuam aqui. ${e.message}`;
      avisarErro(e);
    }
  }

  repintar = pintarTudo;
  pintarTudo();
  trocar(pe, enviar);
  raiz.append(
    h('header.topo', null, botao('', { icone: 'voltar', tipo: 'so-icone', rotulo: 'Voltar', aoTocar: () => voltar() }), h('h1', { tabIndex: -1 }, 'Adicionar')),
    h('div.adicionar', null, galeria, camera, area, campos, pe));
  const pararSaida = aoSairDoApp(() => persistir.agora());
  return () => { repintar = null; pararSaida(); persistir.agora(); };
}

export async function criarColecao(nomeNovo) {
  const existente = estado.colecoes.find((c) => c.nome.localeCompare(nomeNovo, 'pt-BR', { sensitivity: 'base' }) === 0);
  if (existente) return existente;
  try { return await db.colecoes.salvar({ nome: nomeNovo }); } catch (e) { avisarErro(e); return null; }
}

/** Colar e arrastar funcionam em qualquer tela. */
export function ligarEntradasGlobais() {
  addEventListener('paste', (e) => {
    const imgs = [...(e.clipboardData?.files || [])].filter(ehImagem);
    if (!imgs.length || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (receberArquivos(imgs, { unicos: true })) ir('/adicionar');
  });
  const veu = h('div.veu-soltar', { hidden: true }, h('p', null, 'Solte para guardar'));
  document.body.append(veu);
  let dentro = 0;
  const temArquivo = (e) => [...(e.dataTransfer?.types || [])].some((t) => t === 'Files' || t === 'text/uri-list');
  const livre = () => !document.querySelector('dialog[open]') && !location.hash.startsWith('#/simular') && !location.hash.startsWith('#/corpo');
  addEventListener('dragenter', (e) => { if (temArquivo(e) && livre()) { dentro++; veu.hidden = false; } });
  addEventListener('dragleave', () => { dentro = Math.max(0, dentro - 1); if (!dentro) veu.hidden = true; });
  addEventListener('dragover', (e) => { if (temArquivo(e)) e.preventDefault(); });
  addEventListener('drop', (e) => {
    dentro = 0;
    veu.hidden = true;
    if (e.defaultPrevented || !temArquivo(e)) return;
    e.preventDefault();
    if (!livre()) return;
    const url = e.dataTransfer.getData('text/uri-list').split('\n')[0];
    const n = e.dataTransfer.files.length ? receberArquivos(e.dataTransfer.files) : 0;
    if (/^https?:/.test(url)) receberTexto({ url });
    if (n || url) ir('/adicionar');
  });
}

