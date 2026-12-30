// Gera dist/pwa/ (instalável) e dist/meu-flash.html (arquivo único, abre por duplo clique).
//   node ferramentas/build.mjs                 build completo
//   node ferramentas/build.mjs --sem-modelo    sem os arquivos de reconhecimento, para testar a interface
//   node ferramentas/build.mjs --saida=PASTA   grava em outra pasta
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const semModelo = args.includes('--sem-modelo');
const saida = resolve(raiz, args.find((a) => a.startsWith('--saida='))?.slice(8) || 'dist');
const pwa = join(saida, 'pwa');
const c = (...p) => join(raiz, ...p);
const hash = (b, n = 12) => createHash('sha256').update(b).digest('hex').slice(0, n);
const mb = (n) => `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

function parar(msg) {
  console.error(`\nBuild interrompido: ${msg}\n`);
  process.exit(1);
}

const NECESSARIOS = [
  'src/index.html', 'src/sw.js', 'src/manifest.webmanifest', 'src/css/app.css', 'src/css/simulador.css', 'src/js/app.js',
  'src/js/modelo.js', 'src/js/catalogo.js', 'src/js/silhueta.js', 'src/js/ia.js', 'src/js/ia-worker.js', 'src/js/busca.js', 'src/js/simulador.js', 'src/js/ui/simulador.js',
  'src/icones/icone-192.png', 'src/icones/icone-512.png', 'src/icones/icone-mascara-512.png', 'src/icones/apple-touch-icon.png',
  'ferramentas/worker-ia.mjs', 'modelo/vetores.json',
  ...(semModelo ? [] : ['modelo/visao.onnx']),
];
if (!existsSync(c('node_modules/esbuild'))) parar('as dependências não estão instaladas. Rode "npm install" antes.');
const faltam = NECESSARIOS.filter((a) => !existsSync(c(a)));
if (faltam.length) parar(`faltam arquivos do projeto:\n  - ${faltam.join('\n  - ')}${faltam.includes('modelo/visao.onnx') ? '\nPara testar sem o reconhecimento, use: npm run build -- --sem-modelo' : ''}`);

const { montarWorkerIA, ARQUIVO_WASM } = await import(pathToFileURL(c('ferramentas/worker-ia.mjs')).href);
if (!semModelo && !existsSync(ARQUIVO_WASM)) parar(`falta ${ARQUIVO_WASM}. Rode "npm install".`);

const pacote = JSON.parse(await readFile(c('package.json'), 'utf8'));
const worker = await montarWorkerIA();
const data = new Date();
const versao = `${pacote.version} (${String(data.getDate()).padStart(2, '0')}/${String(data.getMonth() + 1).padStart(2, '0')}/${data.getFullYear()})`;

const comum = {
  bundle: true, minify: true, format: 'iife', target: ['es2022', 'chrome109', 'safari16.4', 'firefox115'], charset: 'utf8',
  legalComments: 'none', logLevel: 'warning', absWorkingDir: raiz,
};
const pesados = {};
if (!semModelo) for (const [nome, arq] of [['modelo/visao.onnx', c('modelo/visao.onnx')], [`modelo/${basename(ARQUIVO_WASM)}`, ARQUIVO_WASM]]) {
  const b = await readFile(arq);
  pesados[nome] = { hash: hash(b), tamanho: b.length };
}
const definir = (ehPwa) => ({ __PESADOS__: JSON.stringify(ehPwa ? pesados : {}), __IA_WORKER__: JSON.stringify(worker), __VERSAO__: JSON.stringify(versao), __PWA__: String(ehPwa) });

function csp(roteiro) {
  return [
    "default-src 'none'", `script-src ${roteiro} 'wasm-unsafe-eval' blob:`, "worker-src 'self' blob:", "connect-src 'self' blob: data:",
    "img-src 'self' blob: data:", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "media-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
  ].join('; ');
}
const modeloHtml = await readFile(c('src/index.html'), 'utf8');
function montarHtml(trocas) {
  let html = modeloHtml;
  for (const [marca, valor] of Object.entries(trocas)) {
    if (!html.includes(`<!--${marca}-->`)) parar(`src/index.html perdeu a marca <!--${marca}-->.`);
    html = html.replace(`<!--${marca}-->`, () => valor);
  }
  return html;
}

// ---------------------------------------------------------------- licenças de terceiros
// Os textos saem dos próprios pacotes instalados. O que o pacote não traz (onnxruntime-web, modelo) está em licencas/,
// copiado do repositório oficial de cada projeto.
const versaoDe = async (p) => JSON.parse(await readFile(c('node_modules', p, 'package.json'), 'utf8')).version;
const TERCEIROS = [
  ['TinyCLIP ViT-40M-32-Text-19M-LAION400M (codificador de imagem, convertido para ONNX int8)', 'https://github.com/microsoft/Cream/tree/main/TinyCLIP', 'licencas/tinyclip.txt'],
  [`ONNX Runtime Web ${await versaoDe('onnxruntime-web')}`, 'https://github.com/microsoft/onnxruntime', 'licencas/onnxruntime.txt'],
  [`fflate ${await versaoDe('fflate')}`, 'https://github.com/101arrowz/fflate', 'node_modules/fflate/LICENSE'],
  [`Grenze Gotisch, fonte (Fontsource ${await versaoDe('@fontsource-variable/grenze-gotisch')})`, 'https://github.com/Omnibus-Type/Grenze-Gotisch', 'node_modules/@fontsource-variable/grenze-gotisch/LICENSE'],
  [`Hanken Grotesk, fonte (Fontsource ${await versaoDe('@fontsource-variable/hanken-grotesk')})`, 'https://github.com/marcologous/hanken-grotesk', 'node_modules/@fontsource-variable/hanken-grotesk/LICENSE'],
  ['Avisos de terceiros contidos no ONNX Runtime (texto original, em inglês)', 'https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt', 'licencas/onnxruntime-terceiros.txt'],
];
const semTexto = TERCEIROS.filter(([, , arq]) => !existsSync(c(arq))).map(([nome]) => nome);
if (semTexto.length) parar(`falta o texto de licença de: ${semTexto.join('; ')}`);
const regua = '='.repeat(72);
const licencas = `Licenças de terceiros usadas pelo Meu Flash\n\n${TERCEIROS.map(([n], k) => `${k + 1}. ${n}`).join('\n')}\n\n${(await Promise.all(TERCEIROS.map(async ([n, u, arq], k) => `${regua}\n${k + 1}. ${n}\n${u}\n${regua}\n\n${(await readFile(c(arq), 'utf8')).replace(/\r\n/g, '\n').trim()}\n`))).join('\n')}`;

await rm(pwa, { recursive: true, force: true });
await mkdir(join(pwa, 'icones'), { recursive: true });

// ---------------------------------------------------------------- PWA
const r = await build({
  ...comum, define: definir(true), entryPoints: { app: c('src/js/app.js'), estilo: c('src/css/app.css') },
  outdir: pwa, entryNames: '[name]-[hash]', assetNames: 'fontes/[name]-[hash]', loader: { '.woff2': 'file' }, metafile: true,
}).catch((e) => parar(`o esbuild encontrou erro:\n${e.message}`));
const saidas = Object.keys(r.metafile.outputs).map((p) => relative(pwa, resolve(raiz, p)));
const js = saidas.find((p) => /^app-.*\.js$/.test(p));
const css = saidas.find((p) => /^estilo-.*\.css$/.test(p));

await writeFile(join(pwa, 'index.html'), montarHtml({
  csp: `<meta http-equiv="Content-Security-Policy" content="${csp("'self'")}">`,
  icones: '<link rel="manifest" href="./manifest.webmanifest">\n<link rel="icon" type="image/png" href="./icones/icone-192.png">\n<link rel="apple-touch-icon" href="./icones/apple-touch-icon.png">',
  estilos: `<link rel="stylesheet" href="./${css}">`,
  roteiro: `<script src="./${js}"></script>`,
}));
await cp(c('src/manifest.webmanifest'), join(pwa, 'manifest.webmanifest'));
for (const i of await readdir(c('src/icones'))) if (i.endsWith('.png')) await cp(c('src/icones', i), join(pwa, 'icones', i));
await writeFile(join(pwa, 'licencas.txt'), licencas);
await writeFile(join(saida, 'licencas.txt'), licencas); // acompanha o arquivo único
if (!semModelo) {
  await mkdir(join(pwa, 'modelo'), { recursive: true });
  await cp(c('modelo/visao.onnx'), join(pwa, 'modelo/visao.onnx'));
  await cp(ARQUIVO_WASM, join(pwa, 'modelo', basename(ARQUIVO_WASM)));
}

async function listar(dir, prefixo = '') {
  const l = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) l.push(...await listar(join(dir, e.name), `${prefixo}${e.name}/`)); else l.push(prefixo + e.name);
  }
  return l;
}
const arquivos = {};
for (const a of (await listar(pwa)).sort()) arquivos[a] = hash(await readFile(join(pwa, a)));
const sw = (await readFile(c('src/sw.js'), 'utf8')).replace('self.__ARQUIVOS__', () => JSON.stringify(arquivos)).replace('__VERSAO__', () => versao);
if (sw.includes('__ARQUIVOS__')) parar('src/sw.js perdeu a marca da lista de arquivos.');
await writeFile(join(pwa, 'sw.js'), sw);

// ---------------------------------------------------------------- arquivo único
const u = await build({
  ...comum, define: definir(false), entryPoints: { app: c('src/js/app.js'), estilo: c('src/css/app.css') },
  outdir: join(saida, '_'), write: false, loader: { '.woff2': 'dataurl' },
}).catch((e) => parar(`o esbuild encontrou erro:\n${e.message}`));
const pega = (ext) => u.outputFiles.find((f) => f.path.endsWith(ext)).text;
// Dentro de <script>, "</script" fecharia a etiqueta e "<!--" mudaria o modo de leitura; em JS as duas formas escapadas são equivalentes.
const codigo = pega('.js').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3C!--');
const estilo = pega('.css').replace(/<\/(style)/gi, '<\\/$1');
if (/<\/script|<!--/i.test(codigo)) parar('o código ainda contém uma sequência que quebraria o arquivo único.');
const sha = createHash('sha256').update(codigo).digest('base64');
const icone = `data:image/png;base64,${(await readFile(c('src/icones/icone-192.png'))).toString('base64')}`;
const apple = `data:image/png;base64,${(await readFile(c('src/icones/apple-touch-icon.png'))).toString('base64')}`;
const embutirBytes = (id, b) => `<script type="application/octet-stream" id="${id}">${gzipSync(b, { level: 9 }).toString('base64')}</script>`;
const embutir = async (id, arq) => embutirBytes(id, await readFile(arq));
const dadosModelo = semModelo ? '' : `${await embutir('dados-modelo', c('modelo/visao.onnx'))}\n${await embutir('dados-wasm', ARQUIVO_WASM)}\n`;
const unico = montarHtml({
  csp: `<meta http-equiv="Content-Security-Policy" content="${csp(`'sha256-${sha}'`)}">`,
  icones: `<link rel="icon" type="image/png" href="${icone}">\n<link rel="apple-touch-icon" href="${apple}">`,
  estilos: `<style>${estilo}</style>`,
  roteiro: `${embutirBytes('dados-licencas', Buffer.from(licencas))}\n${dadosModelo}<script>${codigo}</script>`,
});
await writeFile(join(saida, 'meu-flash.html'), unico);

const externos = [...unico.replace(/<script type="application[\s\S]*?<\/script>/g, '').matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
if (externos.length) parar(`o arquivo único aponta para fora: ${externos.join(', ')}`);

// Hospedagens gratuitas (GitHub Pages) recusam arquivo acima de 100 MB.
for (const arq of [join(saida, 'meu-flash.html'), ...(await listar(pwa)).map((a) => join(pwa, a))]) {
  if ((await stat(arq)).size > 100e6) parar(`${relative(raiz, arq)} passou de 100 MB.`);
}

const totalPwa = (await Promise.all((await listar(pwa)).map((a) => stat(join(pwa, a))))).reduce((s, x) => s + x.size, 0);
console.log(`Meu Flash ${versao}${semModelo ? ', SEM o modelo de reconhecimento' : ''}`);
console.log(`  ${relative(raiz, pwa) || pwa}/  ${Object.keys(arquivos).length + 1} arquivos, ${mb(totalPwa)}`);
console.log(`  ${relative(raiz, join(saida, 'meu-flash.html'))}  ${mb(Buffer.byteLength(unico))}`);
