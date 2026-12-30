// Ajustes: backup, espaço, coleções, reconhecimento e limpeza.
import * as db from '../db.js';
import { h, botao, trocar, plural, data, tamanhoLegivel } from './dom.js';
import { estado, ouvir, mudar } from './estado.js';
import { abrirFolha, confirmar, pedirTexto } from './folha.js';
import { abrirEmbutido } from './embutido.js';
import { avisar, avisarErro } from './avisos.js';
import { exportarAgora, importarArquivo, confirmarEntrega } from './copias.js';
import { criarColecao } from './adicionar.js';
import { recomecarAnalise, temImagem } from './analise.js';
import { suspender, tentarDeNovo } from './fila.js';
import { linhaDaFila, recortar, notaSemRede } from './ideias.js';
import { ir } from './nav.js';

export function telaAjustes(raiz, { q }) {
  const entrada = h('input', { type: 'file', accept: '.zip,application/zip', class: 'so-leitor', tabIndex: -1, 'aria-hidden': 'true', onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importarArquivo(f).then(pintarTudo); } });
  const secao = (id, titulo, ...f) => h('section.secao', { id: `sec-${id}` }, h('h2', { tabIndex: -1 }, titulo), ...f);

  const ultimo = h('div.espaco');
  const espaco = h('div.espaco');
  const colecoes = h('div');
  const progresso = linhaDaFila();

  async function pintarBackup() {
    const [feito, entrega] = await Promise.all([db.ajustes.obter('ultimoBackup', 0), db.ajustes.obter('entregaPorConferir', null)]).catch(() => [0, null]);
    trocar(ultimo,
      h('p.nota', null, feito ? `Último backup em ${data(feito)}.` : 'Você ainda não tem um backup confirmado.'),
      entrega && h('div.linha-acao', null, h('p', null, `Arquivo entregue em ${data(entrega)}. Confira se chegou ao Drive.`),
        botao('Já conferi, chegou', { icone: 'certo', aoTocar: async () => { await confirmarEntrega().catch(avisarErro); pintarBackup(); } })));
  }

  async function pintarEspaco() {
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const protegido = await navigator.storage?.persisted?.().catch(() => false);
    const pct = est?.quota ? Math.max(0.004, est.usage / est.quota) : 0;
    trocar(espaco,
      est?.usage != null && [h('p', null, h('strong', null, tamanhoLegivel(est.usage)), ` em uso de ${tamanhoLegivel(est.quota)} disponíveis para o app.`),
        h('div.progresso.fixo', { 'aria-hidden': 'true' }, h('i', { estilo: { transform: `scaleX(${pct})` } }))],
      protegido
        ? h('p.nota', null, 'Armazenamento protegido: o sistema não apaga suas ideias sozinho quando faltar espaço.')
        : navigator.storage?.persist && h('div.linha-acao', null, h('p', null, 'Se faltar espaço no aparelho, o sistema pode apagar os dados do app. Peça proteção.'),
          botao('Proteger meus dados', { aoTocar: async () => {
            const ok = await navigator.storage.persist().catch(() => false);
            avisar(ok ? 'Dados protegidos.' : 'O navegador recusou por enquanto. Instalar o app na tela inicial costuma liberar. O backup continua valendo.', { duracao: 8000 });
            pintarEspaco();
          } })));
  }

  function pintarColecoes() {
    trocar(colecoes,
      estado.colecoes.length ? h('ul.lista', null, estado.colecoes.map((c) => {
        const n = estado.ideias.filter((i) => i.colecoes.includes(c.id)).length;
        return h('li', null,
          h('button', { type: 'button', class: 'lista-nome', onclick: () => { recortar({ colecao: c.id }); ir('/ideias'); } }, h('span', null, c.nome), h('span.conta', null, String(n))),
          botao('', { icone: 'lapis', tipo: 'so-icone', rotulo: `Renomear ${c.nome}`, aoTocar: async () => {
            const novo = await pedirTexto({ titulo: 'Renomear coleção', rotulo: 'Nome', valor: c.nome });
            if (novo) db.colecoes.salvar({ ...c, nome: novo }).catch(avisarErro);
          } }),
          botao('', { icone: 'lixo', tipo: 'so-icone', rotulo: `Apagar ${c.nome}`, aoTocar: () => apagarColecao(c) }));
      })) : h('p.nota', null, 'Agrupe ideias por projeto: “Braço fechado”, “Com a Ana”, “Pequenas”.'),
      botao('Nova coleção', { icone: 'pasta', aoTocar: async () => { const n = await pedirTexto({ titulo: 'Nova coleção', rotulo: 'Nome', acao: 'Criar' }); if (n) criarColecao(n); } }));
  }

  async function apagarColecao(c) {
    const membros = estado.ideias.filter((i) => i.colecoes.includes(c.id)).map((i) => i.id);
    try {
      await db.colecoes.apagar(c.id);
      for (const id of membros) await mudar(id, (o) => { o.colecoes = o.colecoes.filter((x) => x !== c.id); }, { manterDatas: true });
      avisar(`Coleção apagada. ${membros.length ? 'As ideias continuam guardadas.' : ''}`, { acao: { texto: 'Desfazer', fn: async () => {
        await db.colecoes.salvar(c);
        for (const id of membros) await mudar(id, (o) => { o.colecoes = [...o.colecoes, c.id]; }, { manterDatas: true });
      } } });
    } catch (e) { avisarErro(e); }
  }

  async function refazer() {
    const alvo = estado.ideias.filter(temImagem);
    if (!alvo.length) { avisar('Não há imagens para analisar.'); return; }
    if (!(await confirmar({ titulo: 'Refazer as análises?', texto: `Vou olhar de novo ${plural(alvo.length, 'desenho', 'desenhos')}. O que você confirmou ou corrigiu fica como está; as minhas sugestões não conferidas são trocadas.`, acao: 'Refazer' }))) return;
    suspender(true);
    try { for (const i of alvo) await mudar(i.id, (o) => { recomecarAnalise(o); }, { manterDatas: true }); } catch (e) { avisarErro(e); }
    suspender(false);
    tentarDeNovo();
  }

  async function apagarTudo() {
    const ok = await confirmar({
      titulo: 'Apagar tudo?', exigir: 'APAGAR', acao: 'Apagar tudo',
      texto: [`Saem deste aparelho ${plural(estado.ideias.length, 'ideia', 'ideias')}, as fotos do seu corpo, as simulações e as coleções. Não dá para desfazer.`, 'Só um backup traz de volta.'],
    });
    if (!ok) return;
    suspender(true);
    try {
      await db.apagarTudo();
      if (globalThis.caches) await caches.delete('mf-compartilhado').catch(() => {});
      avisar('Tudo apagado.');
      ir('/ideias', { substituir: true });
    } catch (e) { avisarErro(e); } finally { suspender(false); }
  }

  async function verLicencas() {
    try {
      const r = document.getElementById('dados-licencas') ? await abrirEmbutido('dados-licencas') : await fetch('./licencas.txt');
      if (!r.ok) throw new Error(`licenças: ${r.status}`);
      const texto = await r.text();
      abrirFolha({ titulo: 'Licenças de terceiros', classe: 'alta', conteudo: h('pre.licencas', { tabIndex: 0, lang: 'en' }, texto) });
    } catch (e) { avisarErro(e); }
  }

  function pintarTudo() { pintarBackup(); pintarEspaco(); pintarColecoes(); }

  raiz.append(h('header.topo', null, h('h1', { tabIndex: -1 }, 'Ajustes')),
    h('div.ajustes', null, entrada,
      secao('backup', 'Backup',
        h('p', null, 'Suas ideias e fotos só existem neste aparelho. Se ele quebrar ou você limpar o navegador, só o backup traz tudo de volta.'),
        ultimo,
        h('div.acoes', null, botao('Salvar backup', { icone: 'subir', tipo: 'primario', aoTocar: () => exportarAgora().then(pintarBackup) }), botao('Restaurar backup', { icone: 'baixar', aoTocar: () => entrada.click() })),
        h('p.nota', null, 'Para guardar no Google Drive, escolha o Drive ao salvar. Restaurar também aceita um arquivo do Drive, e soma ao que já está aqui sem duplicar.')),
      secao('colecoes', 'Coleções', colecoes),
      secao('reconhecimento', 'Reconhecimento',
        h('p', null, 'O estilo é identificado dentro do aparelho; nenhuma imagem sai daqui. Eu aprendo com cada sugestão que você confirma ou corrige.'),
        h('p.nota', null, notaSemRede()),
        progresso.el,
        botao('Refazer análises', { icone: 'refazer', aoTocar: refazer })),
      secao('espaco', 'Espaço no aparelho', espaco),
      secao('apagar', 'Apagar tudo', h('p', null, 'Recomeça do zero, neste aparelho.'), botao('Apagar tudo', { icone: 'lixo', tipo: 'perigo', aoTocar: apagarTudo })),
      secao('sobre', 'Sobre',
        h('p.nota.versao', null, `Meu Flash ${typeof __VERSAO__ === 'string' ? __VERSAO__ : 'em desenvolvimento'}`),
        h('p', null, 'Usa TinyCLIP e ONNX Runtime Web, da Microsoft, e fflate, sob licença MIT; e as fontes Grenze Gotisch e Hanken Grotesk, sob SIL Open Font License 1.1.'),
        botao('Ver as licenças', { aoTocar: verLicencas }))));
  pintarTudo();
  const alvo = q.get('ver') && raiz.querySelector(`#sec-${CSS.escape(q.get('ver'))}`);
  if (alvo) requestAnimationFrame(() => alvo.scrollIntoView());
  const parar = ouvir(pintarColecoes);
  return () => { parar(); progresso.soltar(); };
}

