import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import * as db from '../src/js/db.js';
import { exportar, importar, textoDoLembrete, nomeDoArquivo, tipoDeImagem } from '../src/js/backup.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3, 4, 5]);
const png = (extra = 0) => new Blob([PNG, new Uint8Array([extra])], { type: 'image/png' });
const DIA = 864e5;

async function acervo() {
  const im = await db.imagens.salvar({ blob: png(1), mini: png(2), largura: 30, altura: 20 });
  const c = await db.colecoes.salvar({ nome: 'Braço' });
  const vetor = new Float32Array(512).fill(0.25);
  const sugestoes = { estilos: [{ id: 'old-school', p: 0.9 }], temas: [], elementos: [], cor: { id: 'colorida', p: 1 }, confianca: 'alta', candidatos: ['old-school'], corMedida: { s: 0.3 } };
  const i = await db.ideias.salvar({ titulo: 'Caveira <img onerror=x>', imagemIds: [im.id], estilos: ['old-school'], elementos: ['caveira', 'Kombi azul'], colecoes: [c.id], favorita: true, ia: { estado: 'confirmada', sugestoes, vetor } });
  const f = await db.fotosCorpo.salvar({ titulo: 'Antebraço', parte: 'antebraco-interno', blob: png(3), mini: png(4), largura: 10, altura: 10 });
  const s = await db.simulacoes.salvar({ titulo: 'Teste', fotoCorpoId: f.id, ideiaId: i.id, imagemId: im.id, previa: png(5), camadas: [{ id: 'c1', imagemId: im.id, x: 0.5, y: 0.4, malha: { cols: 2, linhas: 2, pontos: [[0, 0.1]] }, mascara: png(6) }], rascunho: true });
  return { im, c, i, f, s };
}
const adulterar = async (zip, mexer) => {
  const arqs = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const d = JSON.parse(strFromU8(arqs['dados.json']));
  mexer(d, arqs);
  arqs['dados.json'] = strToU8(JSON.stringify(d));
  return new Blob([zipSync(arqs)]);
};

beforeEach(() => db.apagarTudo());

test('ida e volta preserva tudo, inclusive vetor, máscara e prévia', async () => {
  const a = await acervo();
  const zip = await exportar();
  await db.apagarTudo();
  const r = await importar(zip);
  assert.deepEqual(r, { ideias: { novas: 1, atualizadas: 0, iguais: 0 }, imagens: 1, fotosCorpo: 1, simulacoes: 1, ignoradas: 0, total: 4 });
  const i = await db.ideias.obter(a.i.id);
  assert.equal(i.titulo, a.i.titulo);
  assert.deepEqual(i.elementos, ['caveira', 'Kombi azul']);
  assert.equal(i.atualizadaEm, a.i.atualizadaEm);
  assert.deepEqual([...i.ia.vetor], [...a.i.ia.vetor]);
  assert.deepEqual(i.ia.sugestoes.corMedida, { s: 0.3 });
  const s = await db.simulacoes.obter(a.s.id);
  assert.deepEqual(new Uint8Array(await s.camadas[0].mascara.arrayBuffer()), new Uint8Array(await png(6).arrayBuffer()));
  assert.equal(s.previa.type, 'image/png');
  assert.deepEqual(new Uint8Array(await s.previa.arrayBuffer()), new Uint8Array(await png(5).arrayBuffer()));
  assert.equal(s.rascunho, true);
  assert.deepEqual({ ...s, previa: 0, camadas: 0 }, { ...a.s, previa: 0, camadas: 0 });
  assert.deepEqual(s.camadas[0].malha.pontos, [[0, 0.1]]);
  assert.equal((await db.fotosCorpo.obter(a.f.id)).parte, 'antebraco-interno');
});

test('importar duas vezes não duplica nada', async () => {
  await acervo();
  const zip = await exportar();
  const r = await importar(zip);
  assert.equal(r.ideias.iguais, 1);
  assert.equal(r.imagens + r.fotosCorpo + r.simulacoes + r.ideias.novas, 0);
  for (const l of ['ideias', 'imagens', 'colecoes', 'fotosCorpo', 'simulacoes']) assert.equal((await db[l].listar()).length, 1, l);
});

test('sem fotos do corpo, nem elas nem as simulações saem', async () => {
  await acervo();
  const arqs = unzipSync(new Uint8Array(await (await exportar({ comCorpo: false })).arrayBuffer()));
  assert.equal(Object.keys(arqs).filter((n) => /^(corpo|simulacoes)/.test(n)).length, 0);
  const d = JSON.parse(strFromU8(arqs['dados.json']));
  assert.deepEqual([d.fotosCorpo, d.simulacoes], [[], []]);
  assert.ok(!/Antebraço|mascara|previa/.test(strFromU8(arqs['dados.json'])));
});

test('vence a versão alterada por último, nos dois sentidos', async () => {
  const a = await acervo();
  const zip = await exportar();
  await db.ideias.salvar({ ...a.i, titulo: 'Editada depois', atualizadaEm: a.i.atualizadaEm + 1000 }, { manterDatas: true });
  assert.equal((await importar(zip)).ideias.iguais, 1);
  assert.equal((await db.ideias.obter(a.i.id)).titulo, 'Editada depois');
  await db.ideias.salvar({ ...a.i, titulo: 'Velha', atualizadaEm: 10 }, { manterDatas: true });
  assert.equal((await importar(zip)).ideias.atualizadas, 1);
  assert.equal((await db.ideias.obter(a.i.id)).titulo, a.i.titulo);
});

test('coleção de mesmo nome se funde, sem diferenciar acento e caixa', async () => {
  const a = await acervo();
  const zip = await exportar();
  await db.apagarTudo();
  const minha = await db.colecoes.salvar({ nome: 'braco' });
  await importar(zip);
  assert.equal((await db.colecoes.listar()).length, 1);
  assert.deepEqual((await db.ideias.obter(a.i.id)).colecoes, [minha.id]);
});

test('conteúdo hostil é recusado ou saneado', async () => {
  const a = await acervo();
  const zip = await adulterar(await exportar(), (d, arqs) => {
    d.ideias.push({ id: '../../x', titulo: 'id ruim' }, null, 7, { id: 'boa', titulo: { a: 1 }, estilos: ['nao-existe', 'fine-line', 3], elementos: ['x'.repeat(500)], situacao: 'hack', imagemIds: ['fantasma'], criadaEm: 'ontem', ia: { estado: 'confirmada', vetor: '!!' }, extra: 'fora' });
    d.imagens.push({ id: 'html', arquivo: 'imagens/mal.png', largura: 1, altura: 1 }, { id: 'foge', arquivo: '../dados.json' });
    arqs['imagens/mal.png'] = strToU8('<svg onload="alert(1)">aaaaaaaa');
    d.simulacoes.push({ id: 'orfa', fotoCorpoId: 'nada' });
  });
  await db.apagarTudo();
  const r = await importar(zip);
  assert.equal(r.ignoradas, 6);
  const b = await db.ideias.obter('boa');
  assert.equal(b.titulo, '');
  assert.deepEqual(b.estilos, ['fine-line']);
  assert.equal(b.elementos[0].length, 60);
  assert.equal(b.situacao, 'ideia');
  assert.deepEqual(b.imagemIds, []);
  assert.equal(b.ia.estado, 'sem-imagem');
  assert.equal(b.ia.vetor, null);
  assert.equal('extra' in b, false);
  assert.equal(await db.imagens.obter('html'), null);
  assert.ok(await db.ideias.obter(a.i.id));
});

test('arquivos que não são backup dão mensagem clara e não mexem no banco', async () => {
  const casos = [
    [new Blob(['isto não é zip']), /não abre como backup/],
    [new Blob([zipSync({ 'a.txt': strToU8('oi') })]), /falta o arquivo de dados/],
    [new Blob([zipSync({ 'dados.json': strToU8('{quebrado') })]), /danificado/],
    [new Blob([zipSync({ 'dados.json': strToU8('{"app":"outro"}') })]), /não é um backup/],
    [new Blob([zipSync({ 'dados.json': strToU8('{"app":"meu-flash","formato":99}') })]), /versão mais nova/],
  ];
  for (const [b, re] of casos) await assert.rejects(importar(b), (e) => e.codigo === 'invalido' && re.test(e.message));
  assert.equal((await db.ideias.listar()).length, 0);
});

test('backup cortado pela metade é recusado', async () => {
  await acervo();
  const u = new Uint8Array(await (await exportar()).arrayBuffer());
  await assert.rejects(importar(new Blob([u.subarray(0, u.length / 2)])), (e) => e.codigo === 'invalido');
});

test('lembrete: 20 ideias novas ou 30 dias', () => {
  const agora = 100 * DIA;
  const n = (q, quando) => Array.from({ length: q }, () => ({ criadaEm: quando, atualizadaEm: quando }));
  assert.equal(textoDoLembrete({ ideias: [], agora }), null);
  assert.equal(textoDoLembrete({ ideias: n(19, agora - DIA), agora }), null);
  assert.match(textoDoLembrete({ ideias: n(20, agora - DIA), agora }), /20 ideias/);
  assert.match(textoDoLembrete({ ideias: n(1, agora - 31 * DIA), agora }), /só existem neste aparelho/);
  assert.match(textoDoLembrete({ ideias: n(2, agora - DIA), ultimo: agora - 40 * DIA, agora }), /há 40 dias/);
  assert.equal(textoDoLembrete({ ideias: n(2, agora - 50 * DIA), ultimo: agora - 40 * DIA, agora }), null);
  assert.equal(textoDoLembrete({ ideias: n(30, agora - DIA), adiadoAte: agora + 1, agora }), null);
});

test('nome do arquivo e tipos', () => {
  const d = new Date(2026, 0, 5, 9, 7);
  assert.equal(nomeDoArquivo(d), 'meu-flash-2026-01-05-0907.zip');
  assert.equal(nomeDoArquivo(d, new Set(['meu-flash-2026-01-05-0907.zip'])), 'meu-flash-2026-01-05-0907-2.zip');
  assert.equal(tipoDeImagem(PNG), 'image/png');
  assert.equal(tipoDeImagem(strToU8('<svg xmlns="x"></svg>')), null);
});
