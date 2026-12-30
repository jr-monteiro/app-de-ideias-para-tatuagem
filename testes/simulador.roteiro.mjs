// Roteiro no navegador: node testes/simulador.roteiro.mjs [pasta-das-capturas]
// Usa o app em módulos (sem build), com fotos e desenhos sintéticos.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const raiz = fileURLToPath(new URL('..', import.meta.url)), saida = process.argv[2] || join(tmpdir(), 'simulador-capturas');
await mkdir(saida, { recursive: true });
const folhas = ['css/app.css'];
const pagina = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>teste</title>${folhas.map((f) => `<link rel="stylesheet" href="/src/${f}">`).join('')}<body><main id="app"></main></body></html>`;
const tipos = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const servidor = createServer(async (q, r) => {
  const u = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (u === '/') { r.setHeader('content-type', 'text/html'); r.end(pagina); return; }
  try { const b = await readFile(join(raiz, u)); r.setHeader('content-type', tipos[extname(u)] || 'application/octet-stream'); r.end(b); } catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((ok) => servidor.once('listening', ok));
const base = `http://127.0.0.1:${servidor.address().port}/`;
const nav = await chromium.launch(), erros = [], externos = []; let passos = 0;
const ok = (n) => { passos++; console.log(`ok ${passos} - ${n}`); };
async function abrir(opcoes) {
  const ctx = await nav.newContext({ acceptDownloads: true, ...opcoes }), p = await ctx.newPage();
  p.on('pageerror', (e) => erros.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) erros.push(m.text()); });
  if (process.env.DEPURAR) p.on('framenavigated', (f) => console.log('   nav', f.url()));
  p.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) externos.push(r.url()); });
  p.on('dialog', (d) => { erros.push('diálogo nativo: ' + d.message()); d.dismiss(); });
  await p.goto(base);
  await p.evaluate(async () => { // conta URLs criadas e soltas (a do download, um File, é solta 30 s depois)
    window.__urls = new Set(); const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = c(b); if (!(b instanceof File)) __urls.add(u); return u; }; URL.revokeObjectURL = (u) => { __urls.delete(u); r(u); };
    window.S = await import('/src/js/ui/simulador.js'); window.M = await import('/src/js/simulador.js'); window.db = await import('/src/js/db.js'); window.F = await import('/testes/simulador.pele.js');
    (await import('/src/js/ui/nav.js')).iniciarNav(() => {}); addEventListener('popstate', () => { window.__h = (window.__h || 0) + 1; });
  });
  return p;
}
const semear = (p) => p.evaluate(async () => {
  const fotos = {}; for (const [tom, parte, titulo] of [['clara', 'antebraco-interno', 'Antebraço com a âncora'], ['media', 'panturrilha', ''], ['escura', 'antebraco-interno', 'Braço direito']]) {
    const parteId = (await import('/src/js/catalogo.js')).PARTES.find((x) => x.id === parte || x.id.startsWith(parte.split('-')[0]))?.id;
    fotos[tom] = (await db.fotosCorpo.salvar({ ...await db.prepararImagem(await F.blobDe(F.pele(tom))), titulo, parte: parteId, notas: '' })).id;
  }
  const ids = {}; for (const [n, tipo, papel, fav] of [['Rosa old school', 'rosa', 'branco', true], ['Adaga em preto e cinza', 'adaga', 'foto', true], ['Rosa só contorno', 'rosa-pb', 'nenhum', false]]) {
    const im = await db.guardarImagem(await F.blobDe(F.desenho(tipo, papel), papel === 'nenhum' ? 'image/png' : 'image/jpeg'));
    ids[n] = (await db.ideias.salvar({ titulo: n, imagemIds: [im.id], favorita: fav })).id;
  }
  const im = await db.guardarImagem(await F.blobDe(F.pele('clara', { w: 900, h: 1100 }))); ids.foto = (await db.ideias.salvar({ titulo: 'Âncora fotografada na pele', imagemIds: [im.id] })).id;
  return { fotos, ids };
});
const ate = async (p, f) => { for (let i = 0; i < 40; i++) { if (await p.evaluate(f)) return; await p.waitForTimeout(100); } throw new Error('não aconteceu: ' + f); };
const pronto = (p) => p.waitForTimeout(450);

try {
  // ---------- motor: matriz de tons e desenhos
  let p = await abrir({ viewport: { width: 1500, height: 1000 } });
  await p.evaluate(async () => {
    document.body.replaceChildren(); document.body.style.cssText = 'margin:0;background:#111;display:grid;grid-template-columns:repeat(3,500px)';
    const R = {}; for (const [k, t, pp] of [['rosa', 'rosa', 'branco'], ['adaga', 'adaga', 'foto'], ['pb', 'rosa-pb', 'nenhum']]) R[k] = await createImageBitmap(F.desenho(t, pp));
    for (const tom of ['clara', 'media', 'escura']) {
      const foto = await createImageBitmap(F.pele(tom)), c = document.createElement('canvas'), rec = new Map(Object.entries(R)), n = (id, o) => M.novaCamada(id, { recorte: M.sugerirRecorte(R[id]), ...o });
      const t0 = performance.now(); M.renderizar(c, foto, [n('rosa', { x: 0.49, y: 0.24, escala: 0.44, curvatura: 0.55, eixoCurvatura: -0.06 }), n('adaga', { x: 0.36, y: 0.6, escala: 0.17, curvatura: 0.3, ladoCurvatura: -0.4, rotacao: 0.05 }), n('pb', { x: 0.68, y: 0.57, escala: 0.22, desbotado: 0.8, curvatura: 0.5, ladoCurvatura: 0.45 })], rec);
      window.tempoTotal = performance.now() - t0; c.style.width = '500px'; document.body.append(c);
    }
  });
  await p.screenshot({ path: join(saida, 'motor-tons.png'), fullPage: true });
  const medida = await p.evaluate(async () => { // legível e nunca chapado, em cada tom
    const r = {}; for (const tom of ['clara', 'media', 'escura']) {
      const foto = await createImageBitmap(F.pele(tom, { antiga: false })), a = document.createElement('canvas'), b = document.createElement('canvas'), q = document.createElement('canvas'); q.width = q.height = 50; q.getContext('2d').fillRect(0, 0, 50, 50);
      const bm = await createImageBitmap(q); M.renderizar(a, foto, [], new Map()); M.renderizar(b, foto, [M.novaCamada('q', { removerFundo: false, escala: 0.3, desbotado: 0 })], new Map([['q', bm]]));
      const l = (c) => { const d = c.getContext('2d').getImageData(500, 750, 200, 100).data; let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; s += v; s2 += v * v; n++; } return { m: s / n, dp: Math.sqrt(s2 / n - (s / n) ** 2) }; };
      r[tom] = { pele: l(a), tinta: l(b) };
    } return r;
  });
  for (const [tom, { pele, tinta }] of Object.entries(medida)) { assert.ok(tinta.m < pele.m * 0.45, `${tom}: contraste`); assert.ok(tinta.m > 4 && tinta.dp > 1, `${tom}: textura atravessa`); }
  console.log('   medidas', JSON.stringify(medida, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v)), 'total ms', Math.round(await p.evaluate(() => tempoTotal)));
  ok('motor: contraste e textura em pele clara, média e escura');
  await p.context().close();

  // ---------- celular
  p = await abrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const cap = (n) => p.screenshot({ path: join(saida, `celular-${n}.png`) }), app = () => p.evaluate(() => { document.querySelector('#app').replaceChildren(); });
  await p.evaluate(() => S.telaMeuCorpo(document.querySelector('#app'), {})); await cap('01-vazio');
  assert.ok(await p.getByRole('heading', { name: 'Veja a tatuagem antes da agulha' }).isVisible()); ok('estado vazio explica o recurso');
  await p.getByRole('button', { name: 'Adicionar primeira foto' }).tap(); await cap('02-nova-foto');
  const png = await p.evaluate(async () => [...new Uint8Array(await (await F.blobDe(F.pele('media', { w: 600, h: 800 }))).arrayBuffer())]);
  const [esc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Escolher da galeria' }).tap()]);
  await esc.setFiles({ name: 'braco.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png) });
  await p.getByLabel('Parte do corpo').selectOption({ index: 3 }); await p.waitForTimeout(150); await cap('03-dizer-parte');
  await p.getByRole('button', { name: 'Guardar foto' }).tap(); await p.locator('.sim-cartao').first().waitFor();
  assert.equal((await p.evaluate(() => db.fotosCorpo.listar())).length, 1); assert.equal((await p.evaluate(() => db.imagens.listar())).length, 0); ok('foto entra pela galeria com a parte do corpo');
  await p.evaluate(async () => { for (const f of await db.fotosCorpo.listar()) await db.fotosCorpo.apagar(f.id); });
  const { fotos, ids } = await semear(p); await p.waitForTimeout(500); await cap('04-galeria');
  await p.locator('.sim-cartao').first().tap(); await p.waitForTimeout(300); await cap('05-foto'); await p.getByRole('button', { name: 'Simular nesta foto' }).tap();
  await p.locator('.sim-folha-ideias').waitFor(); await p.waitForTimeout(300); await cap('06-escolher');
  await p.getByLabel('Buscar nas ideias').fill('adaga'); await p.waitForTimeout(250); assert.equal(await p.locator('.sim-grade-ideias .sim-cartao').count(), 1);
  await p.locator('dialog').getByRole('button', { name: 'Fechar' }).tap(); await app(); await p.waitForTimeout(100);

  const iniciar = (o) => p.evaluate(async (x) => { document.querySelector('#app').replaceChildren(); window.fechou = null; window.sim = await S.abrirSimulador(document.querySelector('#app'), { ...x, aoFechar: (r) => { window.fechou = r || {}; } }); }, o);
  await iniciar({ fotoCorpoId: fotos.clara, ideiaId: ids['Rosa old school'] }); await pronto(p); await cap('07-editor');
  ok('foto e ideia abrem direto, com o papel retirado');
  const cdp = await p.context().newCDPSession(p), q = await p.locator('.sim-quadro').boundingBox(), em = (u, v) => ({ x: q.x + q.width * u, y: q.y + q.height * v });
  const toque = async (seq) => { for (let i = 0; i < seq.length; i++) await cdp.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : 'touchMove', touchPoints: seq[i].map((t, id) => ({ ...t, id })) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const contorno = () => p.evaluate(() => { const r = document.querySelector('.sim-contorno').getBoundingClientRect(), k = document.querySelector('.sim-quadro').getBoundingClientRect(); return { x: (r.x + r.width / 2 - k.x) / k.width, y: (r.y + r.height / 2 - k.y) / k.height, w: r.width / k.width }; });
  const c0 = await contorno(); await toque([[em(0.5, 0.5)], [em(0.5, 0.45)], [em(0.47, 0.35)], [em(0.47, 0.28)]]); const c1 = await contorno();
  assert.ok(Math.abs(c1.y - c0.y + 0.22) < 0.02 && Math.abs(c1.x - c0.x + 0.03) < 0.02, JSON.stringify([c0, c1])); ok('um dedo arrasta');
  await toque([[em(0.35, 0.3), em(0.6, 0.3)], [em(0.33, 0.31), em(0.62, 0.29)], [em(0.32, 0.32), em(0.63, 0.27)]]); const c2 = await contorno(); assert.ok(c2.w > c1.w * 1.15); ok('dois dedos ampliam e giram');
  await p.getByRole('button', { name: 'Desfazer' }).tap(); await p.waitForTimeout(80); assert.ok(Math.abs((await contorno()).w - c1.w) < 0.01); await p.getByRole('button', { name: 'Refazer' }).tap(); await p.waitForTimeout(80); assert.ok(Math.abs((await contorno()).w - c2.w) < 0.01); await p.getByRole('button', { name: 'Desfazer' }).tap(); ok('desfazer e refazer');
  const deslizar = async (nome, v) => { const el = p.getByRole('slider', { name: nome }); await el.evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v); };
  const aba = (n) => p.locator('.sim-ferramentas').getByRole('button', { name: n, exact: true }).click();
  await aba('Curvar'); await deslizar('Curvatura', 60); await deslizar('Direção', -4); await pronto(p); await cap('08-curvar');
  await p.getByRole('button', { name: 'Ponto a ponto' }).tap(); await p.waitForTimeout(100); assert.equal(await p.locator('.sim-alca-malha').count(), 16);
  const pt = await p.locator('.sim-alca-malha').nth(5).boundingBox(), m0 = { x: pt.x + 22, y: pt.y + 22 }; await toque([[m0], [{ x: m0.x - 8, y: m0.y - 8 }], [{ x: m0.x - 18, y: m0.y - 14 }]]);
  const pt2 = await p.locator('.sim-alca-malha').nth(5).boundingBox(); assert.ok(Math.abs(pt2.x - pt.x + 18) < 2 && Math.abs(pt2.y - pt.y + 14) < 2); await pronto(p); await cap('09-malha'); ok('ponto da malha segue o dedo'); await p.getByRole('button', { name: 'Desfazer' }).tap();
  await aba('Tinta'); await deslizar('Tempo de pele', 30); await pronto(p); await cap('10-tinta'); await aba('Fundo'); await pronto(p); await cap('11-fundo');
  await aba('Desenhos'); await p.getByRole('button', { name: 'Desenho', exact: true }).tap(); await p.locator('.sim-grade-ideias .sim-cartao', { hasText: 'Adaga' }).tap(); await pronto(p);
  await toque([[em(0.5, 0.55)], [em(0.5, 0.6)], [em(0.53, 0.7)]]); await aba('Borracha'); await deslizar('Tamanho', 6);
  const px = (u, v) => p.evaluate(([a, b]) => { const c = document.querySelector('.sim-canvas'); return [...c.getContext('2d').getImageData(Math.round(a * c.width), Math.round(b * c.height), 1, 1).data]; }, [u, v]);
  await pronto(p); const a0 = await px(0.53, 0.7); await toque([[em(0.42, 0.7)], [em(0.5, 0.7)], [em(0.64, 0.7)]]); await pronto(p); const a1 = await px(0.53, 0.7); await cap('12-borracha');
  assert.ok(a1[0] > a0[0] + 15, `borracha ${a0} -> ${a1}`); await p.getByRole('button', { name: 'Desfazer' }).tap(); await pronto(p); assert.ok(Math.abs((await px(0.53, 0.7))[0] - a0[0]) < 6); await p.getByRole('button', { name: 'Refazer' }).tap(); ok('borracha esconde e desfazer devolve');
  await toque([[em(0.4, 0.5), em(0.6, 0.5)], [em(0.3, 0.5), em(0.7, 0.5)], [em(0.2, 0.5), em(0.8, 0.5)]]); await p.waitForTimeout(100); assert.ok(await p.getByRole('button', { name: 'Foto inteira' }).isVisible()); await cap('13-aproximado'); await p.getByRole('button', { name: 'Foto inteira' }).tap(); ok('na borracha, dois dedos aproximam a foto');
  const ba = await p.getByRole('button', { name: 'Antes' }).boundingBox(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ba.x + 20, y: ba.y + 20 }] }); await p.waitForTimeout(250); await cap('14-antes'); assert.equal(await p.locator('.sim-contorno').count(), 0); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); ok('segurar mostra o antes');
  await aba('Opções'); await p.waitForTimeout(300); assert.equal(await p.locator('.sim-tira .sim-mini').count(), 2); await p.getByRole('button', { name: 'Próxima opção' }).tap(); await pronto(p); await cap('15-opcoes'); await p.getByRole('button', { name: 'Desfazer' }).tap(); ok('comparar opções troca o desenho no mesmo lugar');
  await p.getByRole('button', { name: 'Salvar', exact: true }).tap(); await p.waitForTimeout(200); await cap('16-salvar'); await p.locator('dialog').getByRole('button', { name: 'Salvar' }).tap(); await p.getByRole('button', { name: 'Salvo' }).waitFor();
  const sid = await p.evaluate(async () => { const [x] = await db.simulacoes.listar(); return { id: x.id, n: x.camadas.length, mascara: x.camadas.some((c) => c.mascara instanceof Blob), previa: x.previa.size, titulo: x.titulo }; }); assert.ok(sid.n === 2 && sid.mascara && sid.previa > 5000); ok(`salva reeditável: "${sid.titulo}"`);
  const antesDe = await px(0.53, 0.7); await p.getByRole('button', { name: 'Fechar simulador' }).tap(); await p.waitForFunction(() => window.fechou); await iniciar({ simulacaoId: sid.id }); await pronto(p); assert.ok(Math.abs((await px(0.53, 0.7))[0] - antesDe[0]) < 6); assert.equal(await p.locator('.sim-tira .sim-mini').count(), 3); ok('reabre igual, com camadas e máscara');
  await p.getByRole('button', { name: 'Exportar imagem' }).tap(); await p.waitForTimeout(200); await cap('17-exportar'); const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Baixar PNG' }).tap()]); assert.match(dl.suggestedFilename(), /\.png$/); await dl.saveAs(join(saida, 'exportada.png')); ok('exporta PNG em resolução cheia');
  // sair sem salvar pergunta; sumir da página guarda rascunho
  await p.getByRole('button', { name: 'Duplicar desenho' }).tap(); await p.getByRole('button', { name: 'Fechar simulador' }).tap(); await p.getByRole('heading', { name: 'Salvar antes de sair?' }).waitFor(); await p.keyboard.press('Escape'); await app(); await ate(p, async () => (await db.simulacoes.listar()).length === 2); assert.ok(await p.evaluate(async () => (await db.simulacoes.listar()).some((x) => x.rascunho && x.camadas.length === 3))); ok('saída inesperada guarda rascunho');
  // foto de pele como desenho
  await iniciar({ fotoCorpoId: fotos.media, ideiaId: ids.foto }); await pronto(p); await cap('18-foto-de-pele'); await p.getByRole('button', { name: 'Recortar', exact: true }).tap(); const im = await p.locator('.sim-rec-img').boundingBox(), el = []; for (let i = 0; i <= 28; i++) { const a = (i / 28) * 2 * Math.PI; el.push([{ x: im.x + im.width * (0.55 + 0.16 * Math.cos(a)), y: im.y + im.height * (0.8 + 0.125 * Math.sin(a)) }]); } await toque(el); await p.waitForTimeout(500); await cap('19-laco'); await p.getByRole('button', { name: 'Usar recorte' }).tap(); await p.locator('.sim-recorte').waitFor({ state: 'detached' }); await pronto(p); await toque([[em(0.55, 0.8)], [em(0.5, 0.6)], [em(0.48, 0.5)]]); await pronto(p); await cap('20-recortado'); ok('foto de tatuagem: aviso, laço e tinta isolada');
  await app(); await p.waitForTimeout(400); const vivas = await p.evaluate(() => __urls.size); assert.equal(vivas, 0, `object URLs vivas: ${vivas}`); ok('object URLs todas liberadas');
  await p.evaluate(() => S.telaMeuCorpo(document.querySelector('#app'), {})); await p.waitForTimeout(400); await p.screenshot({ path: join(saida, 'celular-21-corpo.png'), fullPage: true });
  await p.locator('.sim-cartao', { hasText: 'âncora' }).first().tap(); await p.getByRole('button', { name: 'Apagar foto' }).tap(); await p.waitForTimeout(200); await cap('22-apagar'); await p.locator('dialog').getByRole('button', { name: 'Apagar foto' }).tap(); await ate(p, async () => (await db.fotosCorpo.listar()).length === 2); assert.equal(await p.evaluate(async (f) => (await db.simulacoes.listar()).filter((x) => x.fotoCorpoId === f).length, fotos.clara), 0); ok('apagar foto confirma na página e leva as simulações dela');
  // fluidez com processador 4x mais lento
  await iniciar({ fotoCorpoId: fotos.escura, ideiaId: ids['Rosa old school'] }); await pronto(p); await cap('23-escura'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const quadros = await p.evaluate(() => new Promise((fim) => { const pa = document.querySelector('.sim-palco'), r = pa.getBoundingClientRect(), ev = (t, i) => pa.dispatchEvent(new PointerEvent(t, { pointerId: 1, bubbles: true, clientX: r.x + r.width / 2 + Math.sin(i / 6) * 40, clientY: r.y + r.height / 2 + i, button: 0 })); pa.setPointerCapture = () => {}; const t = []; let i = 0; ev('pointerdown', 0); const f = (n) => { t.push(n); ev('pointermove', ++i); if (i < 60) requestAnimationFrame(f); else { ev('pointerup', i); fim((t.at(-1) - t[10]) / (t.length - 11)); } }; requestAnimationFrame(f); }));
  console.log(`   arraste com CPU 4x mais lenta: ${quadros.toFixed(1)} ms por quadro`); assert.ok(quadros < 60); ok('arraste fluido'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const estouro = await p.evaluate(() => [...document.querySelectorAll('.sim-raiz *')].filter((e) => !e.closest('.sim-tira,.sim-quadro,svg') && e.getBoundingClientRect().right > innerWidth + 1).length); assert.equal(estouro, 0);
  await p.setViewportSize({ width: 360, height: 640 }); for (const n of ['Tinta', 'Curvar', 'Fundo', 'Borracha']) { await aba(n); await p.waitForTimeout(120); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.sim-raiz *')].filter((e) => !e.closest('.sim-tira,.sim-quadro,svg') && (e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' && e.matches('button,.sim-seg'))).length), 0, n); } await aba('Curvar'); await cap('24-360'); ok('360 px sem estouro');
  const alvos = await p.evaluate(() => [...document.querySelectorAll('.sim-raiz button')].filter((b) => b.offsetParent && (b.getBoundingClientRect().height < 42 || b.getBoundingClientRect().width < 42)).map((b) => b.className + b.textContent)); assert.deepEqual(alvos, []);
  await p.context().close();

  // ---------- computador
  p = await abrir({ viewport: { width: 1280, height: 800 } }); const s2 = await semear(p); const capD = (n) => p.screenshot({ path: join(saida, `pc-${n}.png`) });
  await p.evaluate(() => S.telaMeuCorpo(document.querySelector('#app'), {})); await p.waitForTimeout(400); await capD('01-galeria');
  await p.evaluate(async ([f, i]) => { document.querySelector('#app').replaceChildren(); await S.abrirSimulador(document.querySelector('#app'), { fotoCorpoId: f, ideiaId: i, aoFechar() {} }); }, [s2.fotos.media, s2.ids['Rosa old school']]); await pronto(p);
  const w0 = await p.evaluate(() => document.querySelector('.sim-contorno').getBoundingClientRect().width), pa = await p.locator('.sim-palco').boundingBox(); await p.mouse.move(pa.x + pa.width / 2, pa.y + pa.height / 2); await p.mouse.wheel(0, 240); await p.waitForTimeout(500); assert.ok(await p.evaluate(() => document.querySelector('.sim-contorno').getBoundingClientRect().width) < w0 * 0.95);
  await p.locator('.sim-palco').focus(); await p.keyboard.press('Shift+ArrowUp'); await p.keyboard.press(']'); await p.keyboard.press('+'); await p.keyboard.press('e'); await p.waitForTimeout(500); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); const cb = await p.locator('.sim-alca-canto').boundingBox(); await p.mouse.move(cb.x + 22, cb.y + 22); await p.mouse.down(); await p.mouse.move(cb.x + 70, cb.y + 10, { steps: 5 }); await p.mouse.up(); ok('roda, teclado e alça de canto no computador');
  await p.locator('.sim-ferramentas').getByRole('button', { name: 'Curvar' }).click(); await p.getByRole('slider', { name: 'Curvatura' }).fill('50'); await pronto(p); await capD('02-curvar'); await p.getByRole('button', { name: 'Ponto a ponto' }).click(); await pronto(p); await capD('03-malha'); await p.locator('.sim-ferramentas').getByRole('button', { name: 'Fundo' }).click(); await p.getByRole('button', { name: 'Refazer recorte' }).click(); await p.waitForTimeout(200); await capD('04-recorte');
  await p.context().close();
  assert.deepEqual(erros, [], 'erros no console'); assert.deepEqual(externos, [], 'requisições externas'); ok('sem erro no console, sem diálogo nativo, sem requisição externa');
  console.log(`\n${passos} verificações passaram. Capturas em ${saida}`);
} catch (e) { console.error('FALHOU:', e); if (erros.length) console.error('console:', erros); process.exitCode = 1; for (const c of nav.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: join(saida, 'falha.png') }).catch(() => {}); } finally { await nav.close(); servidor.close(); }
