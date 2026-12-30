// Service worker do Meu Flash. O build troca ARQUIVOS pela lista { caminho: hash }.
// Cada arquivo é guardado pelo hash do conteúdo: atualizar o app não baixa de novo o modelo se ele não mudou.
const VERSAO = '__VERSAO__';
const ARQUIVOS = self.__ARQUIVOS__;
// O modelo é grande demais para segurar a instalação: quem baixa, em fatias e com retomada, é a página (src/js/modelo.js).
const PESADOS = /^modelo\//;
const CACHE = 'mf-arquivos';
const COMPARTILHADO = 'mf-compartilhado';
const base = new URL('./', self.location).href;
const chave = (caminho) => `${base}${caminho}?h=${ARQUIVOS[caminho]}`;

async function guardar(caminho) {
  const c = await caches.open(CACHE);
  if (await c.match(chave(caminho))) return;
  const r = await fetch(new Request(base + caminho, { cache: 'no-cache' }));
  if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
  await c.put(chave(caminho), r);
}

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all(Object.keys(ARQUIVOS).filter((a) => !PESADOS.test(a)).map(guardar)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Só mexe no que é deste endereço: outra cópia do app pode morar em outra pasta do mesmo site.
    const vivos = new Set(Object.keys(ARQUIVOS).map(chave));
    const inteiro = (u) => u.replace(/&parte=\d+$/, '');
    for (const nome of [CACHE, 'mf-parcial']) {
      const c = await caches.open(nome);
      for (const r of await c.keys()) if (r.url.startsWith(base) && !vivos.has(inteiro(r.url))) await c.delete(r);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'assumir') self.skipWaiting();
  if (e.data === 'versao') e.source?.postMessage({ versao: VERSAO });
});

async function receberCompartilhamento(req) {
  try {
    const f = await req.formData();
    const c = await caches.open(COMPARTILHADO);
    const n = Date.now();
    let k = 0;
    for (const a of f.getAll('imagens')) {
      if (a && typeof a !== 'string' && a.size) await c.put(`${base}recebido/${n}-${k++}`, new Response(a, { headers: { 'content-type': a.type } }));
    }
    const texto = { titulo: f.get('titulo') || '', texto: f.get('texto') || '', url: f.get('url') || '' };
    if (texto.titulo || texto.texto || texto.url) await c.put(`${base}recebido/texto`, new Response(JSON.stringify(texto)));
  } catch { /* abre em Adicionar mesmo assim */ }
  return Response.redirect(`${base}#/adicionar?compartilhado=1`, 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(base)) return;
  let caminho = decodeURI(url.href.slice(base.length).split(/[?#]/)[0]);
  if (e.request.method === 'POST' && caminho === 'compartilhar') { e.respondWith(receberCompartilhamento(e.request)); return; }
  if (e.request.method !== 'GET') return;
  if (!caminho || (e.request.mode === 'navigate' && !(caminho in ARQUIVOS))) caminho = 'index.html';
  if (!(caminho in ARQUIVOS)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const pronto = await c.match(chave(caminho));
    if (pronto) return pronto;
    const r = await fetch(e.request);
    if (r.status === 200 && !PESADOS.test(caminho)) e.waitUntil(c.put(chave(caminho), r.clone()).catch(() => {}));
    return r;
  })());
});
