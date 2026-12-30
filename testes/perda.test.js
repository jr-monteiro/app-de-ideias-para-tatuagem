// Regressões de perda de dados: faxina de imagens, backup estragado e texto digitado.
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/js/db.js';
import { exportar, importar, medidasDaImagem, crc32 } from '../src/js/backup.js';

const CAB = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
const png = (largura = 30, altura = 20, extra = 0) => { const u = new Uint8Array(400).fill(extra); u.set(CAB); const v = new DataView(u.buffer); v.setUint32(16, largura); v.setUint32(20, altura); return u; };
const imagem = (n) => db.imagens.salvar({ blob: new Blob([png(30, 20, n)], { type: 'image/png' }), mini: new Blob([png(3, 2, n)], { type: 'image/png' }), largura: 30, altura: 20 });
const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
beforeEach(() => db.apagarTudo());

test('faxina tira só o que ninguém usa', async () => {
  const [a, b, c, solta] = [await imagem(1), await imagem(2), await imagem(3), await imagem(4)];
  await db.ideias.salvar({ imagemIds: [a.id] });
  await db.simulacoes.salvar({ fotoCorpoId: 'f', imagemId: b.id, camadas: [{ id: 'k', imagemId: c.id }] });
  assert.equal(await db.limparImagensSoltas([a.id]), 0);
  assert.equal(await db.limparImagensSoltas(), 1);
  assert.ok(!(await db.imagens.obter(solta.id)));
  assert.equal((await db.imagens.listar()).length, 3);
});

test('faxina não roda enquanto alguém segura imagens, nem depois de uma falha fica presa', async () => {
  const { id } = await imagem(1);
  await db.segurarImagens(async () => { assert.equal(await db.limparImagensSoltas(), 0); });
  assert.ok(await db.imagens.obter(id));
  await assert.rejects(db.segurarImagens(async () => { throw new Error('x'); }), /x/);
  assert.equal(await db.limparImagensSoltas(), 1);
});

test('crc32 confere com o valor de referência', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));

test('bit trocado numa imagem do backup não entra em silêncio, e o backup bom conserta depois', async () => {
  const im = await imagem(7);
  await db.ideias.salvar({ titulo: 'Rosa', imagemIds: [im.id] });
  const bom = await exportar();
  const u = await bytes(bom);
  const nome = new TextEncoder().encode(`imagens/${im.id}.png`);
  const onde = u.findIndex((_, k) => nome.every((x, j) => u[k + j] === x));
  u[onde + nome.length + 200] ^= 0x10;
  await db.apagarTudo();
  const r = await importar(new Blob([u]));
  assert.ok(r.ignoradas >= 1, 'não avisou');
  const guardada = await db.imagens.obter(im.id);
  if (guardada) assert.notDeepEqual(await bytes(guardada.blob), u.subarray(onde + nome.length, onde + nome.length + 400));
  await importar(bom);
  assert.deepEqual(await bytes((await db.imagens.obter(im.id)).blob), png(30, 20, 7));
  assert.deepEqual((await db.ideias.listar())[0].imagemIds, [im.id]);
});

test('uma imagem ilegível no aparelho não impede o backup do resto', async () => {
  const [a, b] = [await imagem(1), await imagem(2)];
  await db.ideias.salvar({ titulo: 'A', imagemIds: [a.id] });
  await db.ideias.salvar({ titulo: 'B', imagemIds: [b.id] });
  const original = Blob.prototype.arrayBuffer;
  let n = 0;
  Blob.prototype.arrayBuffer = function ler() { if (this.size === 400 && n++ === 1) return Promise.reject(new DOMException('x', 'NotReadableError')); return original.call(this); };
  let falhas = 0;
  let zip;
  try { zip = await exportar({ aoFalhar: (k) => { falhas = k; } }); } finally { Blob.prototype.arrayBuffer = original; }
  assert.equal(falhas, 1);
  await db.apagarTudo();
  const r = await importar(zip);
  assert.equal(r.ideias.novas, 2);
  assert.equal(r.imagens, 2);
});

test('medidas lidas do cabeçalho', () => {
  assert.deepEqual(medidasDaImagem(png(4000, 3000)), { largura: 4000, altura: 3000 });
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x0b, 0xb8, 0x0f, 0xa0, 3, 0, 0, 0, 0]);
  assert.deepEqual(medidasDaImagem(jpg), { largura: 4000, altura: 3000 });
  assert.equal(medidasDaImagem(new Uint8Array(20)), null);
});

test('imagem que estouraria a memória ao abrir é recusada', async () => {
  const im = await db.imagens.salvar({ blob: new Blob([png(60000, 60000)], { type: 'image/png' }), mini: null, largura: 60000, altura: 60000 });
  await db.ideias.salvar({ titulo: 'Bomba', imagemIds: [im.id] });
  const zip = await exportar();
  await db.apagarTudo();
  assert.ok((await importar(zip)).ignoradas >= 1);
  assert.equal((await db.imagens.listar()).length, 0);
  assert.equal((await db.ideias.listar()).length, 1);
});

test('texto digitado no instante de fechar volta na abertura seguinte', async () => {
  const guarda = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => guarda.get(k) ?? null, setItem: (k, v) => guarda.set(k, v), removeItem: (k) => guarda.delete(k) } });
  const { recuperarTexto } = await import('../src/js/ui/diario.js');
  const i = await db.ideias.salvar({ titulo: 'Ro', notas: 'fica' });
  guarda.set('meu-flash-digitado', JSON.stringify([{ ideia: i.id, campos: { titulo: 'Rosa', favorita: true } }, { ideia: 'nao-existe', campos: { titulo: 'x' } }, { rascunho: { notas: 'n' } }]));
  await recuperarTexto();
  const d = await db.ideias.obter(i.id);
  assert.deepEqual([d.titulo, d.notas, d.favorita], ['Rosa', 'fica', false]);
  assert.deepEqual(await db.ajustes.obter('rascunho'), { notas: 'n' });
  assert.equal(guarda.size, 0);
  guarda.set('meu-flash-digitado', '{lixo');
  await recuperarTexto();
  assert.equal((await db.ideias.listar()).length, 1);
});
