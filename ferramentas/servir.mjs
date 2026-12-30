// Servidor estático local: node ferramentas/servir.mjs [pasta] [porta]
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };

export function servir(pasta, porta = 4173, endereco = '127.0.0.1') {
  const raiz = resolve(pasta);
  const srv = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const arq = resolve(join(raiz, p));
      if (!arq.startsWith(raiz + sep)) { res.writeHead(403).end(); return; }
      const s = await stat(arq);
      if (!s.isFile()) throw new Error('não é arquivo');
      res.writeHead(200, { 'content-type': TIPOS[extname(arq)] || 'application/octet-stream', 'content-length': s.size, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      createReadStream(arq).pipe(res);
    } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Não encontrado'); }
  });
  return new Promise((ok, falha) => { srv.on('error', falha); srv.listen(porta, endereco, () => ok({ srv, porta: srv.address().port })); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rede = process.argv.includes('--rede');
  const [pasta = join(dirname(fileURLToPath(import.meta.url)), '../dist/pwa'), porta = '4173'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!existsSync(pasta)) { console.error(`A pasta ${pasta} não existe. Rode "npm run build" antes.`); process.exit(1); }
  const { porta: p } = await servir(pasta, Number(porta), rede ? '0.0.0.0' : '127.0.0.1').catch((e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} está ocupada. Tente: npm run servir -- dist/pwa 4180` : e.message); process.exit(1); });
  console.log(`Meu Flash em http://localhost:${p}`);
  if (rede) for (const l of Object.values(networkInterfaces()).flat()) if (l.family === 'IPv4' && !l.internal) console.log(`  na rede local: http://${l.address}:${p} (instalar como app exige https)`);
}
