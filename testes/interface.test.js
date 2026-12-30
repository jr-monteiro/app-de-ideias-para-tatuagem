import test from 'node:test';
import assert from 'node:assert/strict';
import { novaIdeia } from '../src/js/db.js';
import * as A from '../src/js/ui/analise.js';

const vetor = new Float32Array([1, 0]);
const analise = (confianca = 'alta') => ({ estilos: [{ id: 'old-school', p: 0.8 }], temas: [{ id: 'mar', p: 0.5 }], elementos: [{ id: 'ancora', p: 0.6 }], cor: { id: 'colorida', p: 1 }, confianca, candidatos: ['old-school', 'neotradicional'], vetor });
const nova = (o) => novaIdeia({ imagemIds: ['x'], ...o });

test('confiança alta preenche, mas não confirma nem ensina', () => {
  const i = A.aplicarAnalise(nova(), analise());
  assert.deepEqual([i.ia.estado, i.estilos, i.temas, i.elementos, i.cor], ['pendente', ['old-school'], ['mar'], ['ancora'], 'colorida']);
  assert.ok(A.porConferir(i));
  assert.equal(A.porAnalisar(i), false);
  assert.deepEqual(A.exemplosDe([i]), []);
  A.confirmarIdeia(i);
  assert.equal(A.exemplosDe([i]).length, 1);
});

test('dúvida preenche o resto, deixa o estilo em aberto e entra na fila de perguntas', () => {
  const i = A.aplicarAnalise(nova(), analise('duvida'));
  assert.deepEqual([i.ia.estado, i.estilos, i.elementos], ['duvida', [], ['ancora']]);
  assert.ok(A.emDuvida(i));
  A.adiarIdeia(i);
  assert.equal(A.emDuvida(i), false);
  assert.deepEqual(A.exemplosDe([i]), []);
});

test('o que o usuário marcou nunca é trocado pela análise', () => {
  const i = A.aplicarAnalise(nova({ estilos: ['tribal'], temas: ['morte'], cor: 'preto', ia: { estado: 'confirmada' } }), analise());
  assert.deepEqual([i.estilos, i.temas, i.cor, i.ia.estado], [['tribal'], ['morte'], 'preto', 'confirmada']);
  assert.equal(i.ia.vetor, vetor);
});

test('corrigir confirma; esvaziar o estilo deixa em aberto sem voltar à fila', () => {
  const i = A.aplicarAnalise(nova(), analise());
  A.escolherEstilos(i, ['tribal']);
  assert.equal(i.ia.estado, 'confirmada');
  A.escolherEstilos(i, []);
  assert.equal(i.ia.estado, 'duvida');
  assert.equal(A.emDuvida(i), false);
});

test('refazer análise limpa só sugestões não confirmadas', () => {
  const i = A.aplicarAnalise(nova({ temas: ['familia'] }), analise());
  i.elementos.push('Kombi');
  A.recomecarAnalise(i);
  assert.deepEqual([i.estilos, i.temas, i.elementos, i.cor, i.ia.estado], [[], ['familia'], ['Kombi'], null, 'pendente']);
  assert.ok(A.porAnalisar(i));
  const c = A.confirmarIdeia(A.aplicarAnalise(nova(), analise()));
  A.recomecarAnalise(c);
  assert.deepEqual([c.estilos, c.ia.estado, A.porAnalisar(c)], [['old-school'], 'confirmada', true]);
});

test('trocar a capa reanalisa; tirar a última imagem encerra a análise', () => {
  const i = A.aplicarAnalise(nova({ imagemIds: ['x', 'y'] }), analise());
  A.ajustarImagens(i, ['x', 'y', 'z']);
  assert.ok(i.ia.sugestoes);
  A.ajustarImagens(i, ['y', 'x']);
  assert.ok(A.porAnalisar(i));
  A.ajustarImagens(i, []);
  assert.equal(i.ia.estado, 'sem-imagem');
  A.ajustarImagens(i, ['w']);
  assert.equal(i.ia.estado, 'pendente');
});
