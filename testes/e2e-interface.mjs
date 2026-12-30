// Roteiro de ponta a ponta da interface: npm run build && npm run e2e
//   FOTOS=pasta  grava capturas de tela    SEM_MODELO=1  pula o que depende do reconhecimento
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { playwright } from '../ferramentas/navegador.mjs';
import { servir } from '../ferramentas/servir.mjs';
import { gerarDesenhos } from './desenhos.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(`${dist}pwa/index.html`)) { console.error('Rode "npm run build" antes.'); process.exit(1); }
const FOTOS = process.env.FOTOS;
if (FOTOS) await mkdir(FOTOS, { recursive: true });
const comModelo = !process.env.SEM_MODELO && existsSync(`${dist}pwa/modelo/visao.onnx`);
const { srv, porta } = await servir(`${dist}pwa`, 0);
const URL_APP = `http://127.0.0.1:${porta}/`;
const nav = await playwright().chromium.launch();
let passou = 0;
let falhou = 0;

async function etapa(nome, fn) {
  try { await fn(); passou += 1; console.log(`ok    ${nome}`); } catch (e) {
    falhou += 1;
    console.log(`FALHA ${nome}\n      ${e.message.split('\n').slice(0, 12).join('\n      ')}`);
    if (process.env.PARAR) { await nav.close(); process.exit(1); }
  }
}

async function abrir({ largura = 390, altura = 844, url = URL_APP, sw = 'block', ...extra } = {}) {
  const movel = largura < 700;
  const ctx = await nav.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 1, hasTouch: movel, isMobile: movel, locale: 'pt-BR', serviceWorkers: sw, acceptDownloads: true, ...extra });
  const p = await ctx.newPage();
  const problemas = [];
  const externos = [];
  p.on('pageerror', (e) => problemas.push(`erro: ${e.message}`));
  p.on('console', (c) => { if (c.type() === 'error') problemas.push(`console: ${c.text()}`); });
  p.on('dialog', (d) => { problemas.push(`diálogo nativo: ${d.message()}`); d.dismiss(); });
  p.on('request', (r) => { if (!/^(blob|data|file):/.test(r.url()) && !r.url().startsWith(URL_APP)) externos.push(r.url()); });
  await p.goto(url);
  await p.waitForSelector('#tela h1');
  return { ctx, p, problemas, externos };
}
const foto = async (p, n) => { if (FOTOS) await p.screenshot({ path: `${FOTOS}/${n}.png` }); };
const acervo = (p) => p.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('meu-flash');
  r.onsuccess = () => {
    const tx = r.result.transaction(['ideias', 'imagens', 'fotosCorpo', 'simulacoes']);
    const s = {};
    for (const l of ['ideias', 'imagens', 'fotosCorpo', 'simulacoes']) tx.objectStore(l).getAll().onsuccess = (e) => { s[l] = e.target.result.map((x) => ({ ...x, blob: x.blob?.size, mini: x.mini?.size, previa: x.previa?.size, ia: x.ia && { ...x.ia, vetor: x.ia.vetor?.length } })); };
    tx.oncomplete = () => { r.result.close(); ok(s); };
  };
}));
const aba = (p, r) => p.click(`.aba[data-rota=${r}]`);
const semRolagemLateral = async (p) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a página rola para o lado');
async function filaParada(p) {
  for (let k = 0; k < 480; k++) {
    if ((await acervo(p)).ideias.every((i) => !i.imagemIds.length || i.ia.vetor)) return;
    await p.waitForTimeout(500);
  }
  throw new Error('a fila de reconhecimento não terminou');
}
async function guardar(p, arquivos, { juntas = false, titulo, esperar = '.cartao' } = {}) {
  await p.evaluate(() => { location.hash = '#/adicionar'; });
  await p.waitForSelector('#entrada-galeria', { state: 'attached' });
  if (arquivos) await p.setInputFiles('#entrada-galeria', arquivos);
  if (juntas) await p.check('input[value=juntas]');
  if (titulo) await p.fill('#add-titulo', titulo);
  await p.click('.guardar-pe .botao');
  await p.waitForSelector(esperar);
}

// ================================================================ celular
const { ctx, p, problemas, externos } = await abrir();
const desenhos = await gerarDesenhos(p);
const D = Object.fromEntries(desenhos.map((d) => [d.name.replace('.png', ''), d]));

await etapa('primeiro uso ensina o próximo passo', async () => {
  await p.waitForSelector('text=A parede está vazia');
  await semRolagemLateral(p);
  await foto(p, '01-vazio');
  await p.click('text=Adicionar a primeira ideia');
  assert.ok(await p.isDisabled('.guardar-pe .botao'), 'guardar devia estar desligado sem conteúdo');
});

await etapa('texto digitado sobrevive a sair, voltar e recarregar', async () => {
  await p.fill('#add-titulo', 'Andorinha para a vó');
  await p.fill('#add-notas', 'Com o nome dela numa fita <b>x</b>');
  await p.goBack();
  await aba(p, 'adicionar');
  assert.equal(await p.inputValue('#add-titulo'), 'Andorinha para a vó');
  await p.waitForTimeout(700);
  await p.reload();
  await p.waitForFunction(() => document.querySelector('#add-titulo')?.value === 'Andorinha para a vó');
});

await etapa('ideia só de texto vira papel no mural, sem interpretar HTML', async () => {
  await p.click('.guardar-pe .botao');
  await p.waitForSelector('.cartao.texto');
  assert.match(await p.textContent('.papel'), /<b>x<\/b>/);
  assert.equal((await acervo(p)).ideias[0].ia.estado, 'sem-imagem');
});

await etapa('várias imagens: uma ideia para cada', async () => {
  await guardar(p, desenhos);
  const a = await acervo(p);
  assert.equal(a.ideias.length, 1 + desenhos.length);
  assert.ok(a.imagens.every((i) => Math.max(i.largura, i.altura) <= 1600 && i.blob && i.mini));
  await semRolagemLateral(p);
});

await etapa('várias imagens: todas na mesma ideia, com título', async () => {
  await guardar(p, [D.rosa, D.linha], { juntas: true, titulo: 'Fechamento do braço' });
  const i = (await acervo(p)).ideias.find((x) => x.titulo === 'Fechamento do braço');
  assert.equal(i.imagemIds.length, 2);
  assert.equal(await p.textContent('.varias'), '2');
});

await etapa('arquivo que não é imagem e imagem corrompida dão aviso e não se perdem as boas', async () => {
  await guardar(p, [D.ondas, { name: 'quebrada.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') }], { esperar: '.aviso.erro' });
  assert.match(await p.textContent('.aviso.erro'), /1 ideia guardada.*Não consegui abrir/);
  assert.equal(await p.locator('.tiras li').count(), 1);
  await p.click('[aria-label="Dispensar aviso"]');
  await p.click('.tiras .botao');
  await p.evaluate(() => { location.hash = '#/ideias'; });
  await p.waitForSelector('.cartao');
});

if (comModelo) {
  await etapa('reconhecimento em fila termina e só sugere', async () => {
    await filaParada(p);
    const a = await acervo(p);
    const comImagem = a.ideias.filter((i) => i.imagemIds.length);
    assert.ok(comImagem.every((i) => i.ia.vetor === 512 && i.ia.sugestoes), 'faltou analisar');
    assert.ok(comImagem.every((i) => ['pendente', 'duvida'].includes(i.ia.estado)), 'nada pode nascer confirmado');
    await p.waitForTimeout(500);
    await foto(p, '02-mural');
  });

  await etapa('Me ajuda a decidir: um toque por imagem, desfazer e não sei', async () => {
    const antes = (await acervo(p)).ideias.filter((i) => i.ia.estado === 'duvida').length;
    assert.ok(antes >= 3, `poucas dúvidas para testar: ${antes}`);
    await p.click('.chamado.duvida a');
    await p.waitForSelector('.candidato');
    await p.waitForTimeout(500);
    await foto(p, '03-decidir');
    const nome = await p.textContent('.candidato strong');
    await p.click('.candidato');
    await p.waitForFunction((n) => document.querySelector('.decidir-passo .contagem')?.textContent === `Faltam ${n}`, antes - 1);
    let conf = (await acervo(p)).ideias.filter((i) => i.ia.estado === 'confirmada');
    assert.equal(conf.length, 1);
    assert.equal(conf[0].estilos.length, 1, nome);
    await p.click('.decidir-passo >> text=Desfazer');
    await p.waitForFunction((n) => document.querySelector('.decidir-passo .contagem')?.textContent === `Faltam ${n}`, antes);
    assert.equal((await acervo(p)).ideias.filter((i) => i.ia.estado === 'confirmada').length, 0);
    await p.click('text=Não sei');
    await p.waitForFunction((n) => document.querySelector('.decidir-passo .contagem')?.textContent === `Faltam ${n}`, antes - 1);
    await p.click('text=Outro estilo');
    await p.click('.linha-estilo >> text=Tribal');
    await p.waitForFunction((n) => /Falta/.test(document.querySelector('.decidir-passo .contagem')?.textContent) && !document.querySelector('dialog'), antes);
    conf = (await acervo(p)).ideias.filter((i) => i.ia.estado === 'confirmada');
    assert.deepEqual(conf.map((i) => i.estilos), [['tribal']]);
    while (await p.locator('.candidato').count()) { await p.locator('.candidato').first().click(); await p.waitForTimeout(150); }
    await p.waitForSelector('text=Tudo decidido');
    await p.click('text=Voltar às ideias');
  });

  await etapa('sugestão de confiança alta se confirma com um toque no mural', async () => {
    await p.waitForSelector('.cartao');
    const n = await p.locator('.confirmar').count();
    if (!n) { console.log('      (nenhuma sugestão alta neste conjunto)'); return; }
    await p.locator('.confirmar').first().click();
    await p.waitForFunction((k) => document.querySelectorAll('.confirmar').length === k - 1, n);
  });
}

const idRosa = (await acervo(p)).ideias.find((x) => x.titulo === 'Fechamento do braço').id;
await etapa('detalhe: edita e grava na hora; link só abre http(s)', async () => {
  await p.click(`.cartao[data-id="${idRosa}"] a`);
  await p.waitForSelector('.detalhe');
  await p.fill('.campo-titulo input', 'Braço de rosas');
  await p.click('.propriedade.situacao >> text=Quero fazer');
  await p.click('[data-grupo=estilos] button');
  await p.waitForSelector('dialog .linha-estilo');
  await p.click('dialog .linha-estilo >> text=Neotradicional');
  await p.click('dialog >> text=Pronto');
  await p.waitForSelector('dialog', { state: 'detached' });
  await p.click('[data-grupo=partes] button');
  await p.waitForTimeout(350);
  await foto(p, '04-partes');
  await p.click('dialog .ficha >> text="Ombro"');
  await p.click('dialog >> text=Pronto');
  await p.waitForSelector('dialog', { state: 'detached' });
  const link = p.locator('input[type=url]');
  await link.fill('javascript:alert(1)');
  assert.equal(await p.locator('.com-botao a:visible').count(), 0);
  await link.fill('https://exemplo.com/rosa');
  const a = p.locator('.com-botao a');
  assert.equal(await a.getAttribute('href'), 'https://exemplo.com/rosa');
  assert.equal(await a.getAttribute('rel'), 'noopener noreferrer');
  await p.waitForTimeout(700);
  const i = (await acervo(p)).ideias.find((x) => x.id === idRosa);
  assert.equal(i.titulo, 'Braço de rosas');
  assert.equal(i.situacao, 'quero');
  assert.ok(i.estilos.includes('neotradicional'));
  assert.deepEqual(i.partes, ['ombro']);
  assert.equal(i.ia.estado, 'confirmada');
  await p.evaluate(() => scrollTo(0, 0));
  await foto(p, '05-detalhe');
  await semRolagemLateral(p);
});

await etapa('coleção criada na hora aparece no recorte do mural', async () => {
  await p.click('[data-grupo=colecoes] button');
  await p.fill('dialog input[name=nome]', 'Braço fechado');
  await p.click('dialog >> text=Criar');
  await p.waitForSelector('dialog .ficha[aria-pressed=true]');
  await p.click('dialog >> text=Pronto');
  await p.waitForSelector('dialog', { state: 'detached' });
  await aba(p, 'ideias');
  await p.waitForSelector('.escolha select');
  await p.selectOption('.escolha select >> nth=0', { label: 'Braço fechado' });
  await p.waitForFunction(() => document.querySelectorAll('.cartao').length === 1);
  await p.selectOption('.escolha select >> nth=0', { label: 'Todas as coleções' });
});

await etapa('voltar do celular fecha a folha antes da tela', async () => {
  await p.click(`.cartao[data-id="${idRosa}"] a`);
  await p.waitForSelector('.detalhe');
  await p.click('[data-grupo=temas] button');
  await p.waitForSelector('dialog[open]');
  await p.goBack();
  await p.waitForSelector('dialog', { state: 'detached' });
  assert.match(p.url(), /#\/ideia\//);
  assert.ok(await p.evaluate(() => !!document.activeElement.closest('[data-grupo=temas]')), 'o foco não voltou para quem abriu a folha');
  await p.goBack();
  await p.waitForSelector('.corpo-ideias .cartao');
  assert.match(p.url(), /#\/ideias/);
});

await etapa('mural devolve a rolagem ao voltar do detalhe', async () => {
  await p.evaluate(() => scrollTo(0, 500));
  const y = await p.evaluate(() => scrollY);
  const id = await p.evaluate(() => [...document.querySelectorAll('.cartao')].find((c) => { const r = c.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight - 150; }).dataset.id);
  await p.evaluate((x) => document.querySelector(`.cartao[data-id="${x}"] a`).click(), id);
  await p.waitForSelector('.detalhe');
  await p.waitForTimeout(500);
  await p.goBack();
  await p.waitForSelector('.corpo-ideias .cartao');
  await p.waitForTimeout(500);
  assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 5, 'perdeu a posição');
});

await etapa('favoritar, apagar e desfazer', async () => {
  const n = (await acervo(p)).ideias.length;
  await p.click(`.cartao[data-id="${idRosa}"] .favorita`);
  await p.waitForSelector(`.cartao[data-id="${idRosa}"] .favorita[aria-pressed=true]`);
  await p.click(`.cartao[data-id="${idRosa}"] a`);
  await p.click('[aria-label="Apagar ideia"]');
  await p.waitForSelector('text=Ideia apagada.');
  assert.equal((await acervo(p)).ideias.length, n - 1);
  await p.click('.aviso >> text=Desfazer');
  await p.waitForSelector(`.cartao[data-id="${idRosa}"]`);
  const i = (await acervo(p)).ideias.find((x) => x.id === idRosa);
  assert.equal(i.titulo, 'Braço de rosas');
  assert.equal(i.favorita, true);
});

await etapa('buscar: texto acha título, frase oferece filtros, chips e limpar', async () => {
  await aba(p, 'buscar');
  await p.fill('.caixa-busca input', 'vó');
  await p.waitForSelector('.resultados .cartao.texto');
  await p.fill('.caixa-busca input', 'neotradicional no ombro');
  await p.press('.caixa-busca input', 'Enter');
  await p.waitForSelector('.oferta');
  await p.click('.oferta');
  await p.waitForFunction(() => document.querySelectorAll('.ativo').length === 2);
  assert.equal(await p.locator('.resultados .cartao').count(), 1);
  // Com dois estilos na ideia, a legenda precisa mostrar o que foi filtrado, e não só o primeiro.
  assert.match(await p.textContent('.resultados .cartao'), /Neotradicional/);
  await foto(p, '06-busca');
  await p.click('text=Limpar tudo');
  await p.waitForSelector('text=Buscas recentes');
  await p.click('.botoes-grupo >> text=Parte do corpo');
  await p.waitForSelector('dialog .silhueta svg');
  await p.waitForTimeout(300);
  await p.click('dialog .ficha:has-text("Ombro")');
  await p.waitForFunction(() => /Ver 1 ideia/.test(document.querySelector('.folha-pe')?.textContent));
  await p.click('dialog >> text=Ver 1 ideia');
  await p.waitForSelector('dialog', { state: 'detached' });
  assert.equal(await p.locator('.resultados .cartao').count(), 1);
  await p.click('text=Limpar tudo');
});

await etapa('colar imagem em qualquer tela leva a Adicionar', async () => {
  await p.evaluate((b) => {
    const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([u], 'colada.png', { type: 'image/png' }));
    dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, D.ancora.buffer.toString('base64'));
  await p.waitForSelector('.tiras li');
  await p.click('.tiras .botao');
});

await etapa('Meu corpo e simulador abrem e voltam', async () => {
  await aba(p, 'corpo');
  await p.waitForSelector('.hospede > *');
  await p.waitForTimeout(400);
  await foto(p, '07-corpo');
  await p.evaluate((id) => { location.hash = `#/simular?ideia=${id}`; }, idRosa);
  await p.waitForSelector('.sim-raiz');
  assert.equal(await p.locator('text=Esta tela não abriu').count(), 0);
  await p.goBack();
  await p.waitForSelector('.sim-raiz', { state: 'detached' });
  // Braço sintético e uma simulação com máscara, gravados direto no banco como o simulador grava.
  await p.evaluate(async (idIdeia) => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(150, 0, 750, 0);
    g.addColorStop(0, '#8a5a40'); g.addColorStop(0.45, '#d9a582'); g.addColorStop(1, '#7d4f38');
    x.fillStyle = '#5d6a66'; x.fillRect(0, 0, 900, 1200); x.fillStyle = g; x.fillRect(170, 0, 560, 1200);
    const b = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.9));
    const db = await new Promise((ok) => { const r = indexedDB.open('meu-flash'); r.onsuccess = () => ok(r.result); });
    const tx = db.transaction(['fotosCorpo', 'simulacoes', 'ideias'], 'readwrite');
    tx.objectStore('fotosCorpo').put({ id: 'braco', titulo: 'Braço sintético', parte: 'antebraco-interno', blob: b, mini: b, largura: 900, altura: 1200, notas: '', criadaEm: 1000 });
    tx.objectStore('ideias').get(idIdeia).onsuccess = (e) => {
      const imagemId = e.target.result.imagemIds[0];
      tx.objectStore('simulacoes').put({ id: 'sim1', titulo: 'Rosa no braço', fotoCorpoId: 'braco', ideiaId: idIdeia, imagemId, camadas: [{ id: 'c1', imagemId, x: 0.5, y: 0.5, escala: 0.4, rotacao: 0.1, espelhada: false, opacidade: 0.9, malha: null, curvatura: 0.3, eixoCurvatura: 0, removerFundo: true, limiarFundo: 0.15, modo: 'cor', desbotado: 0.2, mascara: null }, { id: 'c2', imagemId, x: 0.2, y: 0.2, escala: 0.1, rotacao: 0, mascara: b }], previa: b, criadaEm: 1000, atualizadaEm: 1000 });
    };
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  }, idRosa);
  await p.evaluate((id) => { location.hash = `#/simular?ideia=${id}&foto=braco`; }, idRosa);
  await p.waitForSelector('.sim-canvas');
  await p.waitForTimeout(1500);
  await foto(p, '08-simular');
  await p.goBack();
  await p.waitForSelector('.sim-raiz', { state: 'detached' });
});

let caminhoBackup;
await etapa('backup exporta e volta inteiro depois de apagar tudo', async () => {
  await p.evaluate(() => { location.hash = '#/ajustes'; });
  await p.waitForSelector('.ajustes');
  const antes = await acervo(p);
  await foto(p, '09-ajustes');
  await p.click('.ajustes >> text=Salvar backup');
  assert.ok(await p.isChecked('dialog .marcar input'), 'a opção de incluir o corpo devia vir marcada');
  const [baixa] = await Promise.all([p.waitForEvent('download'), p.click('dialog >> text=Baixar arquivo')]);
  assert.match(baixa.suggestedFilename(), /^meu-flash-\d{4}-\d\d-\d\d-\d{4}\.zip$/);
  await p.waitForSelector('dialog', { state: 'detached' });
  caminhoBackup = await baixa.path();
  await p.click('.botao >> text=Apagar tudo');
  const ok = p.locator('dialog .primario');
  assert.ok(await ok.isDisabled());
  await p.fill('dialog input', 'apagar');
  await ok.click();
  await p.waitForSelector('text=A parede está vazia');
  assert.equal((await acervo(p)).ideias.length, 0);
  await p.click('text=Tenho um backup');
  await p.waitForSelector('.ajustes');
  await p.setInputFiles('input[accept*=zip]', { name: 'b.zip', mimeType: 'application/zip', buffer: await readFile(caminhoBackup) });
  await p.waitForSelector('.aviso >> text=/Trouxe \\d+ ideias/');
  const depois = await acervo(p);
  const ordem = (l) => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
  assert.deepEqual(ordem(depois.ideias).map(({ ia, ...r }) => ({ ...r, e: ia.estado, v: ia.vetor })), ordem(antes.ideias).map(({ ia, ...r }) => ({ ...r, e: ia.estado, v: ia.vetor })));
  assert.deepEqual(ordem(depois.imagens), ordem(antes.imagens));
  assert.deepEqual(ordem(depois.fotosCorpo), ordem(antes.fotosCorpo));
  assert.ok(antes.simulacoes.length >= 1);
  assert.deepEqual(ordem(depois.simulacoes).map((s) => [s.id, s.previa, s.camadas.map((x) => x.mascara?.size)]), ordem(antes.simulacoes).map((s) => [s.id, s.previa, s.camadas.map((x) => x.mascara?.size)]));
  await p.setInputFiles('input[accept*=zip]', { name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('lixo') });
  await p.waitForSelector('text=/não abre como backup/');
});

await etapa('nenhum erro no console, nenhum diálogo nativo, nenhuma requisição externa', async () => {
  assert.deepEqual(problemas.filter((x) => !/ErroApp/.test(x)), []);
  assert.deepEqual(externos, []);
});
await ctx.close();

// ================================================================ computador
await etapa('computador: arrastar arquivo, filtros laterais e teclado', async () => {
  const { ctx: c2, p: q, problemas: pr } = await abrir({ largura: 1280, altura: 800 });
  await q.evaluate((b) => {
    const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([u], 'arrastada.png', { type: 'image/png' }));
    for (const t of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, D.rosa.buffer.toString('base64'));
  await q.waitForSelector('.tiras li');
  await q.fill('#add-titulo', 'Rosa arrastada');
  await q.click('.linha-opcao >> text=Estilo');
  await q.click('dialog .linha-estilo >> nth=0');
  await q.click('dialog >> text=Pronto');
  await q.waitForSelector('dialog', { state: 'detached' });
  await q.click('.guardar-pe .botao');
  await q.waitForSelector('.cartao');
  await aba(q, 'buscar');
  await q.waitForSelector('.filtros .silhueta svg');
  await q.click('.filtros .ficha:has-text("Old school")');
  await q.waitForSelector('.ativo');
  await foto(q, '10-computador-busca');
  await q.keyboard.press('Tab');
  assert.ok(await q.evaluate(() => document.activeElement !== document.body));
  await semRolagemLateral(q);
  assert.deepEqual(pr, []);
  await c2.close();
});

// ================================================================ caminhos do backup (APIs do sistema simuladas)
async function comApis(cenario, fn) {
  const { ctx: c, p: q, problemas: pr } = await abrir();
  await q.addInitScript((cn) => {
    window.__log = [];
    const ativo = () => navigator.userActivation.isActive;
    navigator.canShare = cn.share ? (d) => !!d.files?.length : undefined;
    navigator.share = cn.share && (async (d) => {
      window.__log.push(['share', d.files[0].name, d.files[0].size, ativo()]);
      if (cn.share !== 'ok') throw new DOMException('x', cn.share);
    });
    if (!cn.seletor) { delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; } else {
      window.showSaveFilePicker = async (o) => {
        window.__log.push(['seletor', o.suggestedName, ativo()]);
        if (cn.seletor === 'AbortError') throw new DOMException('x', 'AbortError');
        let tam = 0;
        return { name: o.suggestedName, createWritable: async () => ({ write: async (b) => { tam = b.size; }, close: async () => {} }), getFile: async () => ({ size: cn.seletor === 'curto' ? tam - 1 : tam }) };
      };
    }
  }, cenario);
  await q.reload();
  await guardar(q, null, { titulo: 'Só texto' });
  await q.evaluate(() => { location.hash = '#/ajustes'; });
  await q.click('.ajustes >> text=Salvar backup');
  const salvar = q.locator('dialog .primario');
  await q.waitForFunction(() => document.querySelector('dialog .primario')?.disabled === false);
  const ajuste = (k) => q.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('meu-flash'); r.onsuccess = () => { r.result.transaction('ajustes').objectStore('ajustes').get(k).onsuccess = (e) => { r.result.close(); ok(e.target.result?.valor ?? null); }; }; }), k);
  await fn({ q, salvar, ajuste, log: () => q.evaluate(() => window.__log) });
  assert.deepEqual(pr, []);
  await c.close();
}

await etapa('backup 1: folha de compartilhar, com texto honesto e conferência manual', () => comApis({ share: 'ok', seletor: 'ok' }, async ({ q, salvar, ajuste, log }) => {
  await q.waitForTimeout(400);
  await foto(q, '11-salvar-backup');
  await salvar.click();
  await q.waitForSelector('.aviso >> text=Confira se chegou ao Drive');
  const l = await log();
  assert.equal(l.length, 1);
  assert.match(l[0][1], /^meu-flash-\d{4}-\d\d-\d\d-\d{4}\.zip$/);
  assert.ok(l[0][2] > 100 && l[0][3], 'o arquivo não estava pronto ou o toque expirou');
  assert.equal(await ajuste('ultimoBackup'), null);
  await q.click('text=Já conferi, chegou');
  await q.waitForSelector('text=/Último backup em \\d\\d\\/\\d\\d\\/\\d{4}/');
  assert.ok(await ajuste('ultimoBackup'));
}));
await etapa('backup: desistir não é erro nem conta como feito', () => comApis({ share: 'AbortError' }, async ({ q, salvar, ajuste }) => {
  await salvar.click();
  await q.waitForSelector('dialog >> text=Nada foi salvo');
  assert.equal(await q.locator('.aviso.erro').count(), 0);
  assert.equal(await ajuste('entregaPorConferir'), null);
  assert.ok(await salvar.isEnabled());
}));
await etapa('backup 2: zip recusado no compartilhar, novo toque vai ao seletor e confere o tamanho', () => comApis({ share: 'NotAllowedError', seletor: 'ok' }, async ({ q, salvar, ajuste, log }) => {
  await salvar.click();
  await q.waitForSelector('dialog >> text=O envio direto não funcionou');
  await salvar.click();
  await q.waitForSelector('.aviso >> text=Backup salvo e conferido');
  assert.deepEqual((await log()).map((x) => x[0]), ['share', 'seletor']);
  assert.ok((await log())[1][2], 'seletor aberto sem toque ativo');
  assert.ok(await ajuste('ultimoBackup'));
  await q.click('.ajustes >> text=Salvar backup');
  await q.waitForFunction(() => document.querySelector('dialog .primario')?.disabled === false);
  assert.match(await q.textContent('dialog .preparo'), /seletor/);
}));
await etapa('backup 3: gravação incompleta não conta; cai no download com instrução', () => comApis({ seletor: 'curto' }, async ({ q, salvar, ajuste }) => {
  await salvar.click();
  await q.waitForSelector('dialog >> text=Não consegui gravar nesse lugar');
  assert.equal(await ajuste('ultimoBackup'), null);
  const [d] = await Promise.all([q.waitForEvent('download'), salvar.click()]);
  assert.match(d.suggestedFilename(), /-2\.zip$|\d{4}\.zip$/);
  await q.waitForSelector('.aviso >> text=toque em + > Fazer upload');
  assert.equal(await ajuste('ultimoBackup'), null);
}));

// ================================================================ nada se perde
/** Contexto novo com o app vazio; confere no fim que não houve erro. */
async function limpo(fn, extra) {
  const { ctx: c, p: q, problemas: pr } = await abrir(extra);
  try { await fn(q, c); assert.deepEqual(pr, []); } finally { await c.close(); }
}
const semDono = (a) => { const ha = new Set(a.imagens.map((x) => x.id)); return a.ideias.flatMap((i) => i.imagemIds).filter((x) => !ha.has(x)); };
const muitas = Array.from({ length: 20 }, (_, k) => ({ ...desenhos[k % desenhos.length], name: `lote-${k}.png` }));

await etapa('apagar logo após abrir e desfazer mais tarde devolve também a imagem', () => limpo(async (q) => {
  await guardar(q, [D.rosa]);
  await q.reload();
  await q.click('.cartao a');
  await q.click('[aria-label="Apagar ideia"]');
  await q.waitForTimeout(6000);
  await q.click('.aviso >> text=Desfazer');
  await q.waitForSelector('.cartao');
  const a = await acervo(q);
  assert.equal(a.ideias.length, 1);
  assert.deepEqual(semDono(a), []);
}));
await etapa('fechar no meio de "todas na mesma ideia" guarda o que já entrou', () => limpo(async (q) => {
  await q.evaluate(() => { location.hash = '#/adicionar'; });
  await q.setInputFiles('#entrada-galeria', muitas);
  await q.check('input[value=juntas]');
  await q.click('.guardar-pe .botao');
  await q.waitForFunction(() => /Guardando ([5-9]|1\d)/.test(document.querySelector('.guardar-pe')?.textContent));
  await q.reload();
  await q.waitForSelector('#tela h1');
  await q.waitForTimeout(1500);
  const a = await acervo(q);
  assert.equal(a.ideias.length, 1);
  assert.ok(a.ideias[0].imagemIds.length >= 4);
  assert.deepEqual(semDono(a), []);
}));
await etapa('imagem escolhida enquanto as outras são guardadas não some', () => limpo(async (q) => {
  await q.evaluate(() => { location.hash = '#/adicionar'; });
  await q.setInputFiles('#entrada-galeria', muitas.slice(0, 15));
  await q.click('.guardar-pe .botao');
  await q.waitForFunction(() => /Guardando [2-5]/.test(document.querySelector('.guardar-pe')?.textContent));
  await q.setInputFiles('#entrada-galeria', muitas.slice(15));
  await q.waitForSelector('.corpo-ideias .cartao', { timeout: 60000 });
  await q.evaluate(() => { location.hash = '#/adicionar'; });
  await q.waitForSelector('#entrada-galeria', { state: 'attached' });
  assert.equal((await acervo(q)).ideias.length + await q.locator('.tiras li').count(), 20);
}));
await etapa('recarregar logo após digitar não perde a última palavra', () => limpo(async (q) => {
  await guardar(q, null, { titulo: 'Primeiro' });
  await q.click('.cartao a');
  await q.fill('.campo-titulo input', 'Rosa da avó');
  await q.reload();
  await q.waitForFunction(() => document.querySelector('.campo-titulo input')?.value === 'Rosa da avó');
}));
await etapa('sem nenhuma ideia, o backup diz que não há o que salvar; com ideias, diz quanto vai', () => limpo(async (q) => {
  await aba(q, 'ajustes');
  await q.click('.ajustes >> text=Salvar backup');
  await q.waitForSelector('text=Ainda não há nada para salvar');
  assert.equal(await q.locator('dialog[open]').count(), 0);
  await guardar(q, [D.rosa, D.linha]);
  await aba(q, 'ajustes');
  await q.click('.ajustes >> text=Salvar backup');
  await q.waitForSelector('dialog >> text=/2 ideias.*2 imagens/');
}));
const semearSimulacao = (q) => q.evaluate(async () => {
  const b = await new Promise((ok) => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d'); x.fillStyle = '#b98a6d'; x.fillRect(0, 0, 600, 800); c.toBlob(ok, 'image/png'); });
  const db = await new Promise((ok) => { const r = indexedDB.open('meu-flash'); r.onsuccess = () => ok(r.result); });
  const tx = db.transaction(['fotosCorpo', 'simulacoes', 'imagens'], 'readwrite');
  tx.objectStore('fotosCorpo').put({ id: 'f1', titulo: 'Pele sintética', parte: 'ombro', blob: b, mini: b, largura: 600, altura: 800, notas: '', criadaEm: 1 });
  tx.objectStore('imagens').getAllKeys().onsuccess = (e) => { const imagemId = e.target.result[0]; tx.objectStore('simulacoes').put({ id: 's1', titulo: '', fotoCorpoId: 'f1', imagemId, camadas: [{ id: 'c1', imagemId, x: 0.5, y: 0.5, escala: 0.4, rotacao: 0, opacidade: 1 }], previa: b, criadaEm: 1, atualizadaEm: 1 }); };
  await new Promise((ok) => { tx.oncomplete = ok; });
  db.close();
});
await etapa('voltar do celular no recorte do simulador fecha só o recorte', () => limpo(async (q) => {
  await guardar(q, [D.rosa]);
  await q.evaluate(() => { location.hash = '#/simular'; });
  await q.waitForSelector('.sim-inicio');
  await semearSimulacao(q);
  await q.reload();
  await q.evaluate(() => { location.hash = '#/simular?sim=s1'; });
  await q.click('.sim-ferramentas [data-id=fundo]');
  await q.click('.sim-bt:has-text("ecort")');
  await q.waitForSelector('.sim-recorte');
  await q.goBack();
  await q.waitForSelector('.sim-recorte', { state: 'detached' });
  assert.match(q.url(), /#\/simular/);
}));

// ================================================================ offline, compartilhar e atualização
await etapa('PWA instala, funciona sem rede e recebe imagem compartilhada', async () => {
  const { ctx: c3, p: q } = await abrir({ sw: 'allow' });
  await q.evaluate(() => navigator.serviceWorker.ready);
  await q.waitForFunction(() => navigator.serviceWorker.controller);
  // O modelo desce depois, em segundo plano: a primeira abertura não espera por ele.
  if (comModelo) {
    const quantos = () => q.evaluate(async () => (await (await caches.open('mf-arquivos')).keys()).filter((k) => /visao\.onnx|\.wasm/.test(k.url)).length);
    for (let k = 0; k < 240 && await quantos() < 2; k++) await q.waitForTimeout(250);
    assert.equal(await quantos(), 2, 'o modelo não desceu');
  }
  await c3.setOffline(true);
  await q.reload();
  await q.waitForSelector('text=A parede está vazia');
  if (comModelo) {
    const r = await q.evaluate(async () => [(await fetch('./modelo/visao.onnx')).ok, (await fetch('./modelo/ort-wasm-simd-threaded.wasm')).ok]);
    assert.deepEqual(r, [true, true]);
  }
  // O Android entrega o compartilhamento como uma navegação POST. Reproduzo com um formulário real a partir de
  // uma página sem a CSP do app (o manifest), que o service worker também serve sem rede.
  await q.goto(`${URL_APP}manifest.webmanifest`);
  await q.evaluate((bs) => {
    const f = document.createElement('form');
    f.method = 'POST'; f.action = './compartilhar'; f.enctype = 'multipart/form-data';
    const arq = document.createElement('input'); arq.type = 'file'; arq.name = 'imagens'; arq.multiple = true;
    const dt = new DataTransfer();
    bs.forEach((b, k) => dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], `${k}.png`, { type: 'image/png' })));
    arq.files = dt.files;
    const t = document.createElement('input'); t.name = 'texto'; t.value = 'Olha essa https://exemplo.com/p/1';
    f.append(arq, t); document.documentElement.append(f);
    f.submit();
  }, [D.rosa, D.ancora].map((d) => d.buffer.toString('base64')));
  await q.waitForSelector('.tiras li');
  assert.match(q.url(), /#\/adicionar/);
  assert.equal(await q.locator('.tiras li').count(), 2);
  assert.equal(await q.inputValue('#add-link'), 'https://exemplo.com/p/1');
  assert.equal(await q.inputValue('#add-notas'), 'Olha essa');
  await q.click('.guardar-pe .botao');
  await q.waitForSelector('.cartao');
  assert.equal((await acervo(q)).ideias.length, 2);
  assert.equal(await q.evaluate(async () => (await (await caches.open('mf-compartilhado')).keys()).length), 0);
  await c3.close();
});

// ================================================================ arquivo único
await etapa('arquivo único abre por file://, guarda e reconhece', async () => {
  const { ctx: c4, p: q, problemas: pr, externos: ex } = await abrir({ url: pathToFileURL(`${dist}meu-flash.html`).href });
  await guardar(q, [D.rosa, D.caveira]);
  await q.click('.cartao a');
  await q.waitForSelector('.detalhe');
  await q.goBack();
  if (comModelo) {
    await filaParada(q);
    await q.waitForTimeout(300);
    const a = await acervo(q);
    assert.ok(a.ideias.every((i) => i.ia.vetor === 512), 'não reconheceu no arquivo único');
  }
  assert.deepEqual(pr, []);
  assert.deepEqual(ex, []);
  await c4.close();
});

await nav.close();
srv.close();
console.log(`\n${passou} etapas passaram, ${falhou} falharam${comModelo ? '' : ' (sem o modelo de reconhecimento)'}.`);
process.exit(falhou ? 1 : 0);
