// Empacota o worker da IA num único texto, para o build embutir no app:
//
//   import { montarWorkerIA, ARQUIVO_WASM } from './worker-ia.mjs';
//   const fonte = await montarWorkerIA();
//   esbuild.build({ ..., define: { __IA_WORKER__: JSON.stringify(fonte) } });
//
// ia.js cria o worker a partir desse texto (blob:), o que funciona em http(s) e em file://.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const requerer = createRequire(import.meta.url);

/** Único arquivo wasm necessário (cerca de 14,8 MB). Nenhum .mjs precisa ser copiado. */
export const ARQUIVO_WASM = requerer.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm');

export async function montarWorkerIA() {
  const r = await build({
    entryPoints: [join(aqui, '../src/js/ia-worker.js')],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    legalComments: 'none',
    define: { 'import.meta.url': '""' },
    logLevel: 'error',
  });
  return r.outputFiles[0].text;
}
