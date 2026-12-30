import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, buscar, sugerirTermos, interpretar } from '../src/js/busca.js';
import { ESTILOS, TEMAS, ELEMENTOS, PARTES, CORES } from '../src/js/catalogo.js';

let n = 0;
const ideia = (x) => ({
  id: 'i' + ++n, titulo: '', notas: '', link: '', tatuador: '', imagemIds: [], estilos: [], temas: [], elementos: [],
  cor: null, partes: [], tamanho: null, situacao: 'ideia', favorita: false, colecoes: [], criadaEm: n, atualizadaEm: n, ...x,
});
const acervo = () => [
  ideia({ titulo: 'Caveira com rosas', estilos: ['old-school'], elementos: ['caveira', 'rosa'], temas: ['morte'], cor: 'colorida', partes: ['antebraco-interno'] }),
  ideia({ titulo: 'Leão do vô', estilos: ['realismo-preto-cinza'], elementos: ['leao'], temas: ['animais', 'familia'], cor: 'preto-cinza', partes: ['ombro'], situacao: 'quero', favorita: true }),
  ideia({ titulo: '', estilos: ['fine-line'], elementos: ['lotus'], cor: 'preto', partes: ['pulso'], tatuador: 'João Conceição', colecoes: ['c1'] }),
  ideia({ titulo: 'Montanhas', estilos: ['fine-line', 'minimalista'], elementos: ['montanha', 'fusca azul'], cor: 'preto', partes: ['tornozelo'], notas: 'viagem à Patagônia', situacao: 'feita' }),
];
const titulos = (r) => r.itens.map((i) => i.titulo);

test('normalizar tira acento e caixa', () => {
  assert.equal(normalizar('  LEÃO   Maçônico Ç '), 'leao maconico c');
  assert.equal(normalizar(null), '');
});

test('sem filtro devolve tudo, das mais recentes para as antigas', () => {
  const a = acervo();
  assert.deepEqual(buscar(a, {}).itens.map((i) => i.id), a.map((i) => i.id).reverse());
  assert.equal(buscar([], { texto: 'leão' }).itens.length, 0);
});

test('acento, plural e sinônimo', () => {
  const a = acervo();
  assert.deepEqual(titulos(buscar(a, { texto: 'leao' })), ['Leão do vô']);
  assert.deepEqual(titulos(buscar(a, { texto: 'LEÕES' })), ['Leão do vô']);
  assert.deepEqual(titulos(buscar(a, { texto: 'crânio' })), ['Caveira com rosas']);
  assert.deepEqual(titulos(buscar(a, { texto: 'skull' })), ['Caveira com rosas']);
  assert.deepEqual(titulos(buscar(a, { texto: 'joao conceicao' })), ['']);
  assert.deepEqual(titulos(buscar(a, { texto: 'patagonia' })), ['Montanhas']);
  assert.deepEqual(titulos(buscar(a, { texto: 'fuscas' })), ['Montanhas']);
});

test('elemento sem tema marcado aparece na busca pelo tema', () => {
  assert.equal(buscar(acervo(), { texto: 'flores' }).itens.length, 2);
});

test('erro de digitação leve, mas sem confundir palavras certas', () => {
  const a = acervo();
  assert.deepEqual(titulos(buscar(a, { texto: 'cavera' })), ['Caveira com rosas']);
  assert.deepEqual(titulos(buscar(a, { texto: 'montnahas' })), ['Montanhas']);
  const gatos = [ideia({ titulo: 'Gato' }), ideia({ titulo: 'Galo' })];
  assert.deepEqual(titulos(buscar(gatos, { texto: 'gato' })), ['Gato']);
  assert.equal(buscar(a, { texto: 'zzzzzz' }).itens.length, 0);
});

test('todas as palavras precisam bater', () => {
  const a = acervo();
  assert.equal(buscar(a, { texto: 'caveira old school no antebraço' }).itens.length, 1);
  assert.equal(buscar(a, { texto: 'caveira aquarela' }).itens.length, 0);
  assert.equal(buscar(a, { texto: 'tatuagem de' }).itens.length, 0);
});

test('OU dentro do grupo, E entre grupos', () => {
  const a = acervo();
  assert.equal(buscar(a, { estilos: ['fine-line', 'old-school'] }).itens.length, 3);
  assert.deepEqual(titulos(buscar(a, { estilos: ['fine-line', 'old-school'], cores: ['preto'], partes: ['tornozelo'] })), ['Montanhas']);
  assert.equal(buscar(a, { favoritas: true }).itens.length, 1);
  assert.equal(buscar(a, { colecao: 'c1' }).itens.length, 1);
  assert.equal(buscar(a, { elementos: ['fusca azul'] }).itens.length, 1);
});

test('contagem de cada grupo ignora o próprio grupo', () => {
  const { contagens: c } = buscar(acervo(), { estilos: ['fine-line'], cores: ['preto'] });
  assert.deepEqual(c.estilos, { 'fine-line': 2, minimalista: 1 });
  assert.deepEqual(c.cores, { preto: 2 });
  assert.deepEqual(c.situacoes, { ideia: 1, feita: 1 });
  const { contagens: d } = buscar(acervo(), { estilos: ['old-school'] });
  assert.deepEqual(d.estilos, { 'old-school': 1, 'realismo-preto-cinza': 1, 'fine-line': 2, minimalista: 1 });
  assert.deepEqual(d.cores, { colorida: 1 });
});

test('ordens', () => {
  const a = acervo();
  assert.deepEqual(titulos(buscar(a, { ordem: 'titulo' })), ['Caveira com rosas', 'Leão do vô', 'Montanhas', '']);
  assert.equal(buscar(a, { ordem: 'antigas' }).itens[0], a[0]);
  const b = [ideia({ titulo: 'Rosa dos ventos', criadaEm: 1 }), ideia({ titulo: 'Outra', notas: 'parecida com rosa', criadaEm: 9 })];
  assert.equal(buscar(b, { texto: 'rosa' }).itens[0], b[0]);
  assert.equal(buscar(b, { texto: 'rosa', ordem: 'recentes' }).itens[0], b[1]);
});

test('ideia editada é reindexada; a lista recebida não é alterada', () => {
  const a = [ideia({ titulo: 'Sol' })];
  assert.equal(buscar(a, { texto: 'sol' }).itens.length, 1);
  a[0].titulo = 'Lua'; a[0].atualizadaEm = 999;
  assert.equal(buscar(a, { texto: 'lua' }).itens.length, 1);
  const lista = acervo(); const copia = [...lista];
  buscar(lista, { ordem: 'titulo' });
  assert.deepEqual(lista, copia);
});

test('interpretar: frase do contrato', () => {
  const { filtros, resto } = interpretar('caveira old school no antebraço em preto');
  assert.deepEqual(filtros.elementos, ['caveira']);
  assert.deepEqual(filtros.estilos, ['old-school']);
  assert.deepEqual(filtros.cores, ['preto']);
  assert.deepEqual([...filtros.partes].sort(), ['antebraco-externo', 'antebraco-interno']);
  assert.equal(resto, '');
});

test('interpretar: plural, erro, contexto e sobra', () => {
  assert.deepEqual(interpretar('Crânios').filtros.elementos, ['caveira']);
  assert.deepEqual(interpretar('cavera no antebraso').filtros.elementos, ['caveira']);
  assert.equal(interpretar('cavera no antebraso').filtros.partes.length, 2);
  assert.deepEqual(interpretar('preto e cinza').filtros.cores, ['preto-cinza']);
  assert.equal(interpretar('leão do João').resto, 'João');
  assert.deepEqual(interpretar('mão com rosa').filtros.elementos, ['mao', 'rosa']);
  const naMao = interpretar('rosa na mão').filtros;
  assert.deepEqual(naMao.elementos, ['rosa']);
  assert.ok(naMao.partes.includes('mao') && naMao.partes.length > 1);
  assert.ok(interpretar('leão nas costas').filtros.partes.length > 1);
  assert.equal(interpretar('favoritas de caveira').filtros.favoritas, true);
  assert.equal(interpretar('').resto, '');
});

test('todo nome do catálogo é reconhecido por interpretar', () => {
  for (const [tipo, lista] of [['estilos', ESTILOS], ['elementos', ELEMENTOS], ['partes', PARTES], ['cores', CORES]]) {
    for (const x of lista) assert.ok(interpretar(x.nome).filtros[tipo].includes(x.id), `${tipo}: ${x.nome}`);
  }
  for (const x of TEMAS) {
    const f = interpretar(x.nome).filtros;
    assert.ok(Object.values(f).some((v) => v.length), x.nome);
  }
});

test('sugerirTermos completa o que se digita', () => {
  const a = acervo();
  assert.deepEqual(sugerirTermos('cavei', a)[0], { tipo: 'elementos', id: 'caveira', nome: 'Caveira', n: 1 });
  assert.equal(sugerirTermos('caveira old sch', a)[0].id, 'old-school');
  assert.equal(sugerirTermos('antebraso', a)[0].tipo, 'partes');
  assert.ok(sugerirTermos('fusca', a).some((s) => s.id === 'fusca azul'));
  assert.deepEqual(sugerirTermos('', a), []);
  assert.deepEqual(sugerirTermos('de', a), []);
});

test('rápido com 5.000 ideias', () => {
  const s = (l, i) => l[i % l.length].id;
  const muitas = Array.from({ length: 5000 }, (_, i) => ideia({
    titulo: `Desenho ${i} ${ELEMENTOS[(i * 7) % ELEMENTOS.length].nome}`, notas: 'referência salva do caderno número ' + i,
    estilos: [s(ESTILOS, i)], temas: [s(TEMAS, i * 3)], elementos: [s(ELEMENTOS, i * 7), s(ELEMENTOS, i * 11)], partes: [s(PARTES, i)], cor: s(CORES, i),
  }));
  let t = performance.now();
  buscar(muitas, { texto: 'cavera old school' });
  const fria = performance.now() - t;
  t = performance.now();
  for (let i = 0; i < 5; i++) buscar(muitas, { texto: 'caveira old school', cores: ['preto'] });
  const quente = (performance.now() - t) / 5;
  console.log(`5.000 ideias: primeira busca ${fria.toFixed(0)} ms, seguintes ${quente.toFixed(0)} ms`);
  assert.ok(fria < 2000 && quente < 300);
});
