import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ESTILOS, TEMAS, ELEMENTOS, CORES, PARTES, TAMANHOS, SITUACOES, DIFERENCAS, diferenca, porId,
} from '../src/js/catalogo.js';
import { REGIOES } from '../src/js/silhueta.js';

const LISTAS = { ESTILOS, TEMAS, ELEMENTOS, CORES, PARTES, TAMANHOS, SITUACOES };

test('ids únicos, em minúsculas com hífen, e nomes únicos em cada lista', () => {
  for (const [nome, lista] of Object.entries(LISTAS)) {
    const ids = lista.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length, `ids repetidos em ${nome}`);
    assert.equal(new Set(lista.map((i) => i.nome)).size, lista.length, `nomes repetidos em ${nome}`);
    for (const item of lista) {
      assert.match(item.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${nome}: ${item.id}`);
      assert.ok(item.nome.trim());
    }
  }
});

test('quantidades previstas', () => {
  assert.ok(ESTILOS.length >= 24 && ESTILOS.length <= 32, `estilos: ${ESTILOS.length}`);
  assert.ok(ELEMENTOS.length >= 100, `elementos: ${ELEMENTOS.length}`);
  assert.deepEqual(CORES.map((c) => c.id), ['colorida', 'preto-cinza', 'preto']);
  assert.deepEqual(TAMANHOS.map((c) => c.id), ['pequena', 'media', 'grande', 'fechamento']);
  assert.deepEqual(SITUACOES.map((c) => c.id), ['ideia', 'quero', 'agendada', 'feita']);
});

test('prompts em inglês (ASCII), sem repetição e na quantidade certa', () => {
  const vistos = new Map();
  for (const [nome, lista, min, max] of [['ESTILOS', ESTILOS, 3, 5], ['TEMAS', TEMAS, 1, 3], ['ELEMENTOS', ELEMENTOS, 1, 3], ['CORES', CORES, 1, 3]]) {
    for (const { id, prompts } of lista) {
      assert.ok(prompts.length >= min && prompts.length <= max, `${nome}/${id}: ${prompts.length} prompts`);
      for (const p of prompts) {
        assert.match(p, /^[\x20-\x7e]+$/, `${nome}/${id}: ${p}`);
        assert.ok(p.split(/\s+/).length <= 40, `prompt longo demais: ${p}`);
        assert.ok(!vistos.has(p), `prompt repetido em ${id} e ${vistos.get(p)}: ${p}`);
        vistos.set(p, id);
      }
    }
  }
});

test('sinônimos presentes e sem repetição dentro do item', () => {
  for (const lista of [ESTILOS, TEMAS, ELEMENTOS, PARTES]) {
    for (const { id, sinonimos } of lista) {
      assert.ok(sinonimos.length > 0, id);
      assert.equal(new Set(sinonimos).size, sinonimos.length, `sinônimo repetido em ${id}`);
    }
  }
});

test('referências cruzadas válidas e todo tema em uso', () => {
  const usados = new Set();
  for (const el of ELEMENTOS) {
    assert.ok(el.temas.length > 0, el.id);
    for (const t of el.temas) {
      assert.ok(porId(TEMAS, t), `${el.id} aponta para o tema inexistente ${t}`);
      usados.add(t);
    }
  }
  for (const t of TEMAS) assert.ok(usados.has(t.id), `tema sem elementos: ${t.id}`);
  for (const e of ESTILOS) {
    assert.ok(e.descricao && e.comoReconhecer, e.id);
    assert.ok(e.confundeCom.length > 0, `${e.id} sem confundeCom`);
    for (const outro of e.confundeCom) {
      assert.notEqual(outro, e.id);
      assert.ok(porId(ESTILOS, outro)?.confundeCom.includes(e.id), `${e.id} x ${outro} não é recíproco`);
    }
  }
});

test('DIFERENCAS cobre todos os pares de confundeCom, com chaves em ordem alfabética', () => {
  for (const e of ESTILOS) {
    for (const outro of e.confundeCom) {
      const d = diferenca(e.id, outro);
      assert.ok(d, `falta a diferença ${e.id} x ${outro}`);
      assert.equal(d, diferenca(outro, e.id));
      assert.deepEqual([d.a.id, d.b.id].sort(), [e.id, outro].sort());
    }
  }
  for (const [chave, d] of Object.entries(DIFERENCAS)) {
    const ids = chave.split('|');
    assert.deepEqual(ids, [...ids].sort());
    assert.deepEqual([d.a.id, d.b.id], ids);
    for (const id of ids) assert.ok(porId(ESTILOS, id), id);
    assert.match(d.pergunta, /\?$/);
    assert.ok(d.pergunta.length <= 100, `pergunta longa: ${d.pergunta}`);
    assert.ok(d.a.dica && d.b.dica && d.a.dica !== d.b.dica);
  }
  assert.equal(diferenca('old-school', 'old-school'), null);
  assert.equal(diferenca('old-school', 'nao-existe'), null);
  assert.equal(diferenca('constructor', undefined), null);
});

test('toda parte é clicável na vista certa, e só nela', () => {
  for (const vista of ['frente', 'costas']) {
    const esperadas = PARTES.filter((p) => p.vista === vista || p.vista === 'ambas').map((p) => p.id).sort();
    const desenhadas = REGIOES[vista].map((r) => r.id).sort();
    assert.deepEqual(desenhadas, esperadas, vista);
  }
  for (const p of PARTES) assert.ok(['frente', 'costas', 'ambas'].includes(p.vista) && p.grupo, p.id);
});
