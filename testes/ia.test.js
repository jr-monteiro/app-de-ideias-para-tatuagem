import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LADO, paraRgb, redimensionar, prepararVisoes, analisarCor, normalizarVetor, lerVetores, vizinhanca,
  misturar, avaliarConfianca, ajustarPelaCor, temasPorElementos, montarAnalise, AJUSTE,
} from '../src/js/ia-nucleo.js';
import { semelhantes, reavaliar, disponivel } from '../src/js/ia.js';
import { ESTILOS, TEMAS, ELEMENTOS, CORES } from '../src/js/catalogo.js';

const json = JSON.parse(readFileSync(new URL('../modelo/vetores.json', import.meta.url), 'utf8'));
const textos = lerVetores(json);

/* ---- imagens sintéticas ---- */
const L = 240, A = 300;
function pintar(fundo, tinta) {
  let semente = 7;
  const ruido = () => ((semente = (semente * 16807) % 2147483647) / 2147483647 - 0.5) * 6;
  const px = new Uint8ClampedArray(L * A * 3);
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
    const sombra = 1 - 0.18 * (x / L); // pele nunca é uniforme
    const c = tinta(x, y, fundo.map((v) => v * sombra)) || fundo.map((v) => v * sombra);
    const r = ruido();
    for (let k = 0; k < 3; k++) px[(y * L + x) * 3 + k] = c[k] + r;
  }
  return px;
}
const dentro = (x, y, r = 70) => (x - L / 2) ** 2 + (y - A / 2) ** 2 < r * r;
const PELES = { clara: [233, 196, 172], media: [196, 144, 110], escura: [120, 80, 58], papel: [252, 251, 247] };
const maior = (c) => ['colorida', 'preto-cinza', 'preto'].sort((a, b) => c[b] - c[a])[0];

test('cor: tolera qualquer tom de pele e papel', () => {
  for (const [nome, pele] of Object.entries(PELES)) {
    const traco = pintar(pele, (x, y) => (dentro(x, y) && (x + y) % 40 < 12 ? [28, 27, 29] : null));
    assert.equal(maior(analisarCor(traco, L, A)), 'preto', 'traço preto em ' + nome);
    // cinza por diluição: a tinta escurece a pele aos poucos
    const cinza = pintar(pele, (x, y, f) => (dentro(x, y) ? f.map((v) => 0.55 * (v * 0.5 + 45 * 0.5) + 0.25 * v * (y / A)) : null));
    assert.notEqual(maior(analisarCor(cinza, L, A)), 'colorida', 'cinza em ' + nome);
    const azul = pintar(pele, (x, y) => (dentro(x, y) ? (x % 50 < 25 ? [40, 90, 190] : [30, 140, 80]) : null));
    assert.equal(maior(analisarCor(azul, L, A)), 'colorida', 'azul e verde em ' + nome);
    const vermelho = pintar(pele, (x, y) => (dentro(x, y) ? [190, 25, 35] : null));
    assert.equal(maior(analisarCor(vermelho, L, A)), 'colorida', 'vermelho em ' + nome);
  }
});

test('cor: sombreado suave em papel é preto e cinza', () => {
  const g = pintar(PELES.papel, (x, y) => (dentro(x, y, 90) ? [1, 1, 1].map(() => 60 + (y / A) * 140) : null));
  assert.equal(maior(analisarCor(g, L, A)), 'preto-cinza');
});

test('cor: pele sem tinta fica indefinida', () => {
  const c = analisarCor(pintar(PELES.media, () => null), L, A);
  assert.ok(Math.max(c.colorida, c.preto, c['preto-cinza']) < 0.5);
});

/* ---- pré-processamento ---- */
test('transparência vira branco', () => {
  assert.deepEqual([...paraRgb(new Uint8ClampedArray([0, 0, 0, 0, 10, 20, 30, 255]))], [255, 255, 255, 10, 20, 30]);
});

test('redimensionar preserva cor chapada e tamanho', () => {
  const r = redimensionar(new Uint8ClampedArray(50 * 30 * 3).fill(97), 50, 30, 20, 40);
  assert.equal(r.length, 20 * 40 * 3);
  assert.ok(r.every((v) => v === 97));
});

test('imagem comprida ganha a visão inteira; quadrada, não; formatos extremos não quebram', () => {
  assert.equal(prepararVisoes(new Uint8ClampedArray(300 * 300 * 3), 300, 300).length, 1);
  const v = prepararVisoes(new Uint8ClampedArray(100 * 900 * 3), 100, 900);
  assert.equal(v.length, 2);
  assert.equal(v[0].length, 3 * LADO * LADO);
  for (const [l, a] of [[1, 1], [1, 700], [2000, 3]]) {
    for (const t of prepararVisoes(new Uint8ClampedArray(l * a * 3), l, a)) assert.ok(t.every(Number.isFinite));
  }
});

/* ---- vetores.json em dia com o catálogo ---- */
test('vetores.json tem exatamente as categorias do catálogo', () => {
  const ids = (l) => l.map((x) => x.id);
  const aviso = 'rode ferramentas/exportar_modelo.py --so vetores';
  assert.deepEqual(json.grupos.estilos.ids, ids(ESTILOS), aviso);
  assert.deepEqual(json.grupos.temas.ids, ids(TEMAS), aviso);
  assert.deepEqual(json.grupos.elementos.ids, ids(ELEMENTOS), aviso);
  assert.deepEqual(json.grupos.cores.ids, ids(CORES), aviso);
  for (const { v } of textos.grupos.estilos) assert.ok(Math.abs(v.reduce((s, x) => s + x * x, 0) - 1) < 1e-5);
});

/* ---- decisão ---- */
test('confiança: alta só com probabilidade e folga', () => {
  const e = (...p) => p.map((x, i) => ({ id: 'e' + i, p: x }));
  assert.equal(avaliarConfianca(e(0.85, 0.05, 0.02)).confianca, 'alta');
  assert.equal(avaliarConfianca(e(0.56, 0.4, 0.02)).confianca, 'duvida');
  assert.equal(avaliarConfianca(e(0.3, 0.05, 0.05)).confianca, 'duvida');
  assert.equal(avaliarConfianca(e(0.85, 0.05, 0.02), 0.1).confianca, 'duvida', 'não parece tatuagem');
  assert.deepEqual(avaliarConfianca(e(0.45, 0.4, 0.01)).candidatos, ['e0', 'e1']);
  assert.deepEqual(avaliarConfianca(e(0.4, 0.3, 0.2)).candidatos, ['e0', 'e1', 'e2']);
});

test('cor medida separa realismo colorido de preto e cinza', () => {
  const b = [{ id: 'realismo', p: 0.5 }, { id: 'realismo-preto-cinza', p: 0.5 }];
  const [c1, c2] = ajustarPelaCor(b, 1), [d1, d2] = ajustarPelaCor(b, 0);
  assert.ok(c1.p > c2.p && d1.p < d2.p);
  assert.ok(Math.abs(c1.p + c2.p - 1) < 1e-9);
});

test('elemento reconhecido puxa o tema', () => {
  const t = temasPorElementos([{ id: 'a', p: 0.1 }, { id: 'b', p: 0.2 }], [{ id: 'cruz', p: 0.9 }], new Map([['cruz', ['a']]]));
  assert.ok(t[0].p > t[1].p);
});

const base = [{ id: 'x', p: 0.6 }, { id: 'y', p: 0.3 }, { id: 'z', p: 0.1 }];
const alvo = normalizarVetor(Float32Array.from({ length: 512 }, (_, i) => Math.sin(i)));
const perto = (k, q = 0.35) => normalizarVetor(alvo.map((v, i) => v + q * 0.044 * Math.cos(i * (k + 2) + k)));
const estilosDe = (e) => e.estilos;

test('aprendizado: um exemplo sozinho não domina, vários mudam a resposta', () => {
  const ex = (n) => Array.from({ length: n }, (_, k) => ({ vetor: perto(k), estilos: ['z'] }));
  const p = (n) => misturar(base, vizinhanca(alvo, ex(n)), estilosDe).find((e) => e.id === 'z').p;
  assert.equal(misturar(base, vizinhanca(alvo, ex(1)), estilosDe)[0].id, 'x');
  assert.ok(vizinhanca(alvo, [{ vetor: alvo, estilos: ['z'] }]).peso < 0.25, 'nem o idêntico');
  assert.ok(p(1) < p(3) && p(3) < p(10));
  assert.equal(misturar(base, vizinhanca(alvo, ex(10)), estilosDe)[0].id, 'z');
  assert.ok(vizinhanca(alvo, ex(400)).peso <= AJUSTE.pesoMaximo);
});

test('aprendizado: exemplos distantes ou sem marcação não interferem', () => {
  const longe = normalizarVetor(Float32Array.from({ length: 512 }, (_, i) => Math.cos(i * 3)));
  assert.equal(vizinhanca(alvo, [{ vetor: longe, estilos: ['z'] }]).peso, 0);
  assert.deepEqual(misturar(base, vizinhanca(alvo, [{ vetor: perto(1), estilos: [] }]), estilosDe), base);
  assert.equal(vizinhanca(alvo, [{ vetor: null }, null]).peso, 0);
  assert.equal(vizinhanca(alvo, undefined).peso, 0);
});

test('mistura exclusiva continua somando 1; a de elementos não apaga o que já havia', () => {
  const v = vizinhanca(alvo, [0, 1, 2].map((k) => ({ vetor: perto(k), estilos: ['y', 'z'], elementos: ['novo'] })));
  assert.ok(Math.abs(misturar(base, v, estilosDe).reduce((s, e) => s + e.p, 0) - 1) < 1e-9);
  const el = misturar(base, v, (e) => e.elementos, false);
  assert.equal(el.find((e) => e.id === 'x').p, 0.6);
  assert.ok(el.find((e) => e.id === 'novo').p > 0);
});

test('Analise segue o contrato e reavaliar aprende sem o modelo', () => {
  const cor = { colorida: 0.9, 'preto-cinza': 0.05, preto: 0.05 };
  const vetor = textos.grupos.elementos.find((e) => e.id === 'caveira').v;
  const a = montarAnalise({ vetor, cor }, textos, []);
  assert.deepEqual(a.cor.id, 'colorida');
  assert.equal(a.elementos[0].id, 'caveira');
  assert.ok(a.estilos.length === 5 && a.elementos.length <= 3 && a.temas.length <= 3);
  assert.ok(a.candidatos.length >= 2 && a.candidatos.length <= 3 && ['alta', 'duvida'].includes(a.confianca));
  assert.equal(a.vetor.length, 512);
  const exemplos = Array.from({ length: 12 }, () => ({ vetor, estilos: ['cordel'], temas: [], elementos: [], cor: 'preto' }));
  assert.equal(reavaliar(a, { exemplos }).estilos[0].id, 'cordel');
  assert.equal(disponivel(), false);
});

test('semelhantes ordena, ignora ideias sem vetor e respeita n', () => {
  const ideias = [
    { id: 'a', ia: { vetor: perto(1, 3) } }, { id: 'b', ia: { vetor: perto(1, 0.1) } }, { id: 'c', ia: { vetor: null } }, { id: 'd' },
  ];
  assert.deepEqual(semelhantes(alvo, ideias).map((x) => x.ideia.id), ['b', 'a']);
  assert.equal(semelhantes(alvo, ideias, 1).length, 1);
  assert.deepEqual(semelhantes(null, ideias), []);
});
