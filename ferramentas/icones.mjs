// Rasteriza src/icones/simbolo.svg nos tamanhos do manifest: npm run icones
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { playwright } from './navegador.mjs';

const pasta = fileURLToPath(new URL('../src/icones/', import.meta.url));
const svg = await readFile(`${pasta}simbolo.svg`, 'utf8');
// [arquivo, lado, fração ocupada pelo símbolo]; maskable respeita a área segura de 80%.
const SAIDAS = [['icone-192.png', 192, 0.8], ['icone-512.png', 512, 0.8], ['icone-mascara-512.png', 512, 0.6], ['apple-touch-icon.png', 180, 0.74]];
const nav = await playwright().chromium.launch();
for (const [nome, lado, f] of SAIDAS) {
  const p = await nav.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1 });
  await p.setContent(`<style>*{margin:0}body{width:${lado}px;height:${lado}px;display:grid;place-items:center;background:#0c1210}svg{width:${lado * f}px;height:${lado * f}px}</style>${svg}`);
  await p.screenshot({ path: pasta + nome });
  await p.close();
}
await nav.close();
console.log(`${SAIDAS.length} ícones em src/icones/`);
