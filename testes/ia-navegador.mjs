// Teste real no Chromium: node testes/ia-navegador.mjs   (precisa do pacote playwright)
// Monta uma página mínima com ia.js, roda o modelo em http:// (como a PWA) e em file://
// (como o arquivo único), com CSP restrita, e compara o vetor com o do PyTorch.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { montarWorkerIA, ARQUIVO_WASM } from '../ferramentas/worker-ia.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const raiz = fileURLToPath(new URL('..', import.meta.url));
const { casos } = JSON.parse(readFileSync(join(raiz, 'testes/ia-referencia.json'), 'utf8'));

const pacote = await build({
  stdin: {
    contents: `import * as ia from './src/js/ia.js'; globalThis.ia = ia;`,
    resolveDir: raiz,
  },
  bundle: true, write: false, minify: true, format: 'iife', charset: 'utf8',
  define: { __IA_WORKER__: JSON.stringify(await montarWorkerIA()) },
});
const js = pacote.outputFiles[0].text.replaceAll('</script', '<\\/script');
const modelo = readFileSync(join(raiz, 'modelo/visao.onnx'));
const wasm = readFileSync(ARQUIVO_WASM);
const csp = (extra) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; ${extra}">`;

const servidor = createServer((q, r) => {
  const rotas = {
    '/': ['text/html', csp("connect-src 'self'") + `<script>${js}</script>`],
    '/modelo/visao.onnx': ['application/octet-stream', modelo],
    '/modelo/ort-wasm-simd-threaded.wasm': ['application/wasm', wasm],
  };
  const [tipo, corpo] = rotas[q.url] || [];
  if (!tipo) return void r.writeHead(404).end();
  r.writeHead(200, { 'content-type': tipo, 'content-length': Buffer.byteLength(corpo) }).end(corpo);
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));

const pasta = mkdtempSync(join(tmpdir(), 'ia-'));
const unico = join(pasta, 'unico.html');
const b64 = (id, b) => `<script type="application/octet-stream" id="${id}">${b.toString('base64')}</script>`;
writeFileSync(unico, csp('') + b64('m', modelo) + b64('w', wasm) + `<script>${js}
const ler = (id) => async () => Uint8Array.from(atob(document.getElementById(id).textContent), c => c.charCodeAt(0)).buffer;
ia.configurar({ modelo: ler('m'), wasm: ler('w') });</script>`);

const nav = await chromium.launch();
let falhou = false;
try {
  for (const [modo, url] of [['http', `http://127.0.0.1:${servidor.address().port}/`], ['file', pathToFileURL(unico).href]]) {
    const pag = await nav.newPage();
    const externos = [], erros = [];
    pag.on('request', (r) => { if (!/^(blob:|file:|http:\/\/127\.0\.0\.1)/.test(r.url())) externos.push(r.url()); });
    pag.on('pageerror', (e) => erros.push(String(e)));
    pag.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    await pag.goto(url);
    const r = await pag.evaluate(async (casos) => {
      const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const t0 = performance.now();
      let avisos = 0, ultimo = null;
      // Duas chamadas ao mesmo tempo: só uma carga.
      await Promise.all([ia.carregar((p) => { avisos++; ultimo = p; }), ia.carregar()]);
      const carga = performance.now() - t0;
      // Maior intervalo sem a tela responder durante a análise.
      let travou = 0, antes = performance.now();
      const relogio = setInterval(() => { const t = performance.now(); travou = Math.max(travou, t - antes); antes = t; }, 4);
      const saida = [];
      for (const c of casos) {
        const t = performance.now();
        const a = await ia.analisar(new Blob([bytes(c.png)], { type: 'image/png' }));
        const ref = new Int16Array(bytes(c.vetor).buffer);
        let p = 0, n = 0;
        for (let i = 0; i < 512; i++) { p += a.vetor[i] * ref[i]; n += ref[i] * ref[i]; }
        saida.push({ nome: c.nome, ms: performance.now() - t, cos: p / Math.sqrt(n), estilo: a.estilos[0], elementos: a.elementos, cor: a.cor, confianca: a.confianca });
      }
      clearInterval(relogio);
      const ruim = await ia.analisar(new Blob(['não é imagem'])).catch((e) => e.message);
      return { carga, avisos, ultimo, travou, saida, ruim, pronto: ia.disponivel(), isolada: globalThis.crossOriginIsolated };
    }, casos);
    console.log(`\n${modo}: carga ${r.carga.toFixed(0)} ms, ${r.ultimo.total / 1e6} MB, tela parada no máximo ${r.travou.toFixed(0)} ms, crossOriginIsolated=${r.isolada}`);
    for (const s of r.saida) console.log(`  ${s.nome}: cos ${s.cos.toFixed(4)}, ${s.ms.toFixed(0)} ms, ${s.cor.id} ${s.cor.p.toFixed(2)}, ${s.estilo.id} ${s.estilo.p.toFixed(2)} (${s.confianca}), [${s.elementos.map((e) => e.id + ' ' + e.p.toFixed(2)).join(', ')}]`);
    assert.ok(r.pronto && r.avisos > 0 && r.ultimo.feito === r.ultimo.total);
    r.saida.forEach((s, i) => {
      assert.ok(s.cos > 0.97, `${s.nome}: vetor difere do PyTorch (${s.cos})`);
      assert.equal(s.cor.id, casos[i].cor, s.nome);
      if (casos[i].elemento) assert.ok(s.elementos.some((e) => e.id === casos[i].elemento), s.nome);
    });
    assert.match(r.ruim, /Não foi possível ler esta imagem/);
    assert.deepEqual(externos, []);
    assert.deepEqual(erros, []);
    await pag.close();
  }
  console.log('\nTudo certo.');
} catch (e) {
  falhou = true;
  console.error(e);
} finally {
  await nav.close();
  servidor.close();
  rmSync(pasta, { recursive: true, force: true });
}
process.exit(falhou ? 1 : 0);
