import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/js/db.js';

test('ideia ganha id, datas e campos padrão', async () => {
  const i = await db.ideias.salvar({ titulo: 'Caveira' });
  assert.match(i.id, /^[0-9a-f-]{36}$/);
  assert.equal(i.situacao, 'ideia');
  assert.equal(i.ia.estado, 'sem-imagem');
  assert.deepEqual(i.estilos, []);
  assert.ok(i.criadaEm <= Date.now() && i.atualizadaEm >= i.criadaEm);
  assert.deepEqual(await db.ideias.obter(i.id), i);
});

test('ideia com imagem nasce pendente de análise', async () => {
  const i = await db.ideias.salvar({ imagemIds: ['a', 'a', 'b'] });
  assert.equal(i.ia.estado, 'pendente');
  assert.deepEqual(i.imagemIds, ['a', 'b']);
});

test('salvar preserva criação e atualiza a data; manterDatas não mexe', async () => {
  const i = await db.ideias.salvar({ titulo: 'x', criadaEm: 5 });
  assert.equal(i.criadaEm, 5);
  const j = await db.ideias.salvar({ ...i, atualizadaEm: 9 }, { manterDatas: true });
  assert.equal(j.atualizadaEm, 9);
  const k = await db.ideias.salvar(j);
  assert.ok(k.atualizadaEm > 9);
});

test('vetor e blob sobrevivem à gravação', async () => {
  const v = new Float32Array([0.5, -0.25]);
  const i = await db.ideias.salvar({ imagemIds: ['z'], ia: { estado: 'confirmada', sugestoes: null, vetor: v } });
  const lido = await db.ideias.obter(i.id);
  assert.ok(lido.ia.vetor instanceof Float32Array);
  assert.deepEqual([...lido.ia.vetor], [0.5, -0.25]);
  const im = await db.imagens.salvar({ blob: new Blob(['abc'], { type: 'image/png' }), mini: new Blob(['a']), largura: 3, altura: 2 });
  assert.equal(await (await db.imagens.obter(im.id)).blob.text(), 'abc');
});

test('mudarIdeia aplica alterações concorrentes sem perder nenhuma', async () => {
  const i = await db.ideias.salvar({ titulo: 'a' });
  await Promise.all([
    db.mudarIdeia(i.id, (o) => { o.titulo = 'b'; }),
    db.mudarIdeia(i.id, (o) => { o.estilos = ['old-school']; }),
    db.mudarIdeia(i.id, (o) => { o.notas = 'n'; }),
  ]);
  const f = await db.ideias.obter(i.id);
  assert.deepEqual([f.titulo, f.estilos, f.notas], ['b', ['old-school'], 'n']);
  assert.equal(await db.mudarIdeia('nao-existe', () => {}), null);
});

test('aoMudar avisa gravação e exclusão, e cancela', async () => {
  const vistos = [];
  const cancelar = db.aoMudar((e) => vistos.push(e));
  const c = await db.colecoes.salvar({ nome: '  Braço fechado ' });
  assert.equal(c.nome, 'Braço fechado');
  await db.colecoes.apagar(c.id);
  cancelar();
  await db.colecoes.salvar({ nome: 'x' });
  assert.deepEqual(vistos, [{ loja: 'colecoes', id: c.id }, { loja: 'colecoes', id: c.id }]);
  assert.equal(await db.colecoes.obter(c.id), null);
});

test('ajustes devolve o padrão e guarda valores falsos', async () => {
  assert.equal(await db.ajustes.obter('nada', 7), 7);
  await db.ajustes.salvar('n', 0);
  assert.equal(await db.ajustes.obter('n', 7), 0);
});

test('apagarTudo esvazia todas as lojas', async () => {
  await db.fotosCorpo.salvar({ titulo: 'braço' });
  await db.simulacoes.salvar({ titulo: 's' });
  await db.apagarTudo();
  for (const l of ['ideias', 'imagens', 'colecoes', 'fotosCorpo', 'simulacoes']) assert.equal((await db[l].listar()).length, 0, l);
  assert.equal(await db.ajustes.obter('n', 'limpo'), 'limpo');
});

test('caber reduz sem ampliar', () => {
  assert.deepEqual(db.caber(4000, 3000, 1600), { largura: 1600, altura: 1200 });
  assert.deepEqual(db.caber(300, 200, 1600), { largura: 300, altura: 200 });
  assert.deepEqual(db.caber(10000, 2, 1600), { largura: 1600, altura: 1 });
});

test('sem IndexedDB o erro orienta em português', async () => {
  const guardado = globalThis.indexedDB;
  const mod = await import('../src/js/db.js?sem-banco');
  Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true });
  await assert.rejects(mod.ideias.listar(), (e) => e.codigo === 'sem-banco' && /navega/.test(e.message));
  globalThis.indexedDB = guardado;
});
