import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/js/simulador.js';

const perto = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} esperado ${b}, veio ${a}`);
/** imagem sintética: fundo(x,y)->[r,g,b], tinta(x,y)->[t_r,t_g,t_b] transmitância 0..1 */
function imagem(w, h, fundo, tinta) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const f = fundo(x / w, y / h), t = tinta(x / w, y / h), o = (y * w + x) * 4;
    for (let q = 0; q < 3; q++) data[o + q] = f[q] * t[q];
    data[o + 3] = 255;
  }
  return { data, width: w, height: h };
}
const px = (r, x, y) => { const o = (Math.floor(y * r.height) * r.width + Math.floor(x * r.width)) * 4; return [...r.data.slice(o, o + 4)]; };
const nada = [1, 1, 1];
// traço preto, bloco cinza e bloco vermelho
const desenho = (x, y) => {
  if (Math.abs(x - 0.3) < 0.02 && y > 0.2 && y < 0.8) return [0.05, 0.05, 0.05];
  if (x > 0.45 && x < 0.55 && y > 0.3 && y < 0.6) return [0.5, 0.5, 0.5];
  if (x > 0.65 && x < 0.78 && y > 0.3 && y < 0.6) return [0.8, 0.12, 0.12];
  return nada;
};

test('papel branco: fundo some, preto fica cheio, cinza vira meio-tom, cor é preservada', () => {
  const r = S.extrairTintaPixels(imagem(300, 300, () => [250, 250, 248], desenho));
  assert.equal(r.diagnostico.tipo, 'papel');
  assert.equal(px(r, 0.1, 0.1)[3], 0);
  assert.ok(px(r, 0.3, 0.5)[3] > 235);
  const cinza = px(r, 0.5, 0.45); assert.ok(cinza[3] > 110 && cinza[3] < 175, `alfa do cinza ${cinza[3]}`);
  assert.ok(Math.max(...cinza.slice(0, 3)) < 30);
  const verm = px(r, 0.7, 0.45); assert.ok(verm[3] > 200 && verm[0] > 150 && verm[1] < 60, `vermelho ${verm}`);
});

test('papel com iluminação desigual e amarelada: fundo some em todos os cantos', () => {
  const luz = (x, y) => { const l = 0.98 - 0.42 * x - 0.12 * y * y; return [250 * l, 238 * l, 215 * l]; };
  const r = S.extrairTintaPixels(imagem(360, 300, luz, desenho));
  assert.equal(r.diagnostico.tipo, 'papel');
  for (const [x, y] of [[0.03, 0.03], [0.97, 0.03], [0.03, 0.97], [0.97, 0.97], [0.6, 0.15], [0.9, 0.5]]) assert.ok(px(r, x, y)[3] < 8, `sobrou fundo em ${x},${y}: ${px(r, x, y)}`);
  assert.ok(px(r, 0.3, 0.5)[3] > 225);
  const c = px(r, 0.5, 0.45)[3]; assert.ok(c > 100 && c < 185, `cinza ${c}`);
});

test('grande área preta no meio não é confundida com papel', () => {
  const r = S.extrairTintaPixels(imagem(300, 300, () => [245, 245, 245], (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.36 ? [0.04, 0.04, 0.04] : nada)));
  assert.ok(px(r, 0.5, 0.5)[3] > 240); assert.equal(px(r, 0.04, 0.04)[3], 0);
});

test('limiar maior apaga mais; modo tinta tira a cor', () => {
  const img = imagem(200, 200, () => [250, 250, 250], (x) => (x > 0.4 && x < 0.6 ? [0.85, 0.85, 0.85] : nada));
  assert.ok(px(S.extrairTintaPixels(img, { limiar: 0.05 }), 0.5, 0.5)[3] > 25);
  assert.equal(px(S.extrairTintaPixels(img, { limiar: 0.6 }), 0.5, 0.5)[3], 0);
  const pb = px(S.extrairTintaPixels(imagem(300, 300, () => [250, 250, 250], desenho), { modo: 'tinta' }), 0.7, 0.45);
  assert.deepEqual(pb.slice(0, 3), [0, 0, 0]); assert.ok(pb[3] > 80 && pb[3] < 240);
});

test('PNG transparente: alfa e cor respeitados; branco interno vira pele', () => {
  const w = 100, data = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 20; x < 80; x++) { const o = (y * w + x) * 4, c = x < 40 ? [20, 90, 200] : x < 60 ? [0, 0, 0] : [255, 255, 255]; data.set([...c, x < 60 ? 200 : 255], o); }
  const r = S.extrairTintaPixels({ data, width: w, height: w });
  assert.equal(r.diagnostico.tipo, 'transparente');
  assert.equal(px(r, 0.05, 0.5)[3], 0);
  assert.deepEqual(px(r, 0.3, 0.5), [20, 90, 200, 200]);
  assert.equal(px(r, 0.5, 0.5)[3], 200); assert.equal(px(r, 0.7, 0.5)[3], 0);
});

test('fundo escuro é reconhecido e o traço claro vira tinta', () => {
  const r = S.extrairTintaPixels(imagem(200, 200, () => [255, 255, 255], (x) => (Math.abs(x - 0.5) < 0.05 ? [0.95, 0.95, 0.95] : [0.06, 0.06, 0.06])));
  assert.equal(r.diagnostico.tipo, 'escuro'); assert.equal(px(r, 0.1, 0.5)[3], 0); assert.ok(px(r, 0.5, 0.5)[3] > 200);
});

for (const [nome, cor] of [['clara', [228, 186, 160]], ['média', [176, 122, 90]], ['escura', [92, 60, 44]]]) {
  test(`foto de tatuagem em pele ${nome}: avisa que é foto e isola a tinta`, () => {
    const pele = (x) => { const l = 0.72 + 0.28 * Math.cos((x - 0.45) * 2.2); return cor.map((v) => v * l); };
    const img = imagem(300, 300, pele, (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.14 ? [0.2, 0.22, 0.25] : nada));
    const r = S.extrairTintaPixels(img, { limiar: 0.3 });
    assert.equal(r.diagnostico.tipo, 'foto');
    assert.ok(px(r, 0.5, 0.5)[3] > 210, `tinta ${px(r, 0.5, 0.5)}`);
    for (const x of [0.05, 0.25, 0.75, 0.95]) assert.ok(px(r, x, 0.5)[3] < 20, `pele em ${x}: ${px(r, x, 0.5)}`);
  });
}

test('laço: fora do polígono não sobra nada', () => {
  const m = S.mascaraPoligono([[20, 20], [80, 20], [50, 80]], 100, 100, 2);
  assert.equal(m[50 * 100 + 50], 255); assert.equal(m[70 * 100 + 22], 0); assert.equal(m[10 * 100 + 50], 0);
  const r = S.extrairTintaPixels(imagem(100, 100, () => [250, 250, 250], () => [0.1, 0.1, 0.1]), { dentro: m, tipo: 'papel', removerFundo: false });
  assert.equal(px(r, 0.1, 0.1)[3], 0); assert.equal(px(r, 0.5, 0.4)[3], 255);
});

test('caixa da tinta acompanha o desenho', () => {
  const c = S.caixaDaTinta(S.extrairTintaPixels(imagem(300, 300, () => [250, 250, 250], desenho)), 0);
  perto(c.u0, 0.28, 0.02); perto(c.u1, 0.78, 0.02); perto(c.v0, 0.2, 0.02); perto(c.v1, 0.8, 0.02);
});

test('mapeador: centro, escala, rotação e espelho', () => {
  const c = S.novaCamada('i', { x: 0.4, y: 0.5, escala: 0.2 }), P = 1.5;
  let f = S.mapeador(c, 2, P); let p = f(0.5, 0.5); perto(p[0], 0.4); perto(p[1], 0.75);
  p = f(0, 0); perto(p[0], 0.3); perto(p[1], 0.55);
  f = S.mapeador({ ...c, espelhada: true }, 2, P); perto(f(0, 0)[0], 0.5);
  f = S.mapeador({ ...c, rotacao: Math.PI / 2 }, 2, P); p = f(1, 0.5); perto(p[0], 0.4); perto(p[1], 0.85);
});

test('cilindro: centro fixo, bordas comprimidas, monotônico e eixo respeitado', () => {
  const c = S.novaCamada('i', { escala: 0.4, curvatura: 1 }), f = S.mapeador(c, 1, 1);
  perto(f(0.5, 0.5)[0], 0.5); perto(f(1, 0.5)[0] - 0.5, 0.2 / (Math.PI / 2)); perto(f(0.5, 0)[1], 0.3);
  let ant = -1; for (let i = 0; i <= 20; i++) { const x = f(i / 20, 0.3)[0]; assert.ok(x >= ant); ant = x; }
  assert.ok(f(0.55, 0.5)[0] - f(0.5, 0.5)[0] > 3 * (f(1, 0.5)[0] - f(0.95, 0.5)[0]));
  const g = S.mapeador({ ...c, eixoCurvatura: Math.PI / 2 }, 1, 1); perto(g(1, 0.5)[0], 0.7); perto(g(0.5, 1)[1] - 0.5, 0.2 / (Math.PI / 2));
  const a = S.mapeador({ ...c, arcoCurvatura: 1 }, 1, 1); assert.ok(a(1, 0.5)[1] > a(0.5, 0.5)[1]);
});

test('malha passa pelos pontos, reamostrar e espelhar mantêm a forma', () => {
  const m = S.novaMalha(4, 4); m.pontos[5] = [0.1, -0.05];
  const d = S.deslocamentoMalha(m, 1 / 3, 1 / 3); perto(d[0], 0.1); perto(d[1], -0.05);
  assert.deepEqual(S.deslocamentoMalha(m, 1, 1).map((v) => Math.abs(v) < 1e-12), [true, true]);
  const r = S.reamostrarMalha(m, 7, 7); perto(S.deslocamentoMalha(r, 1 / 3, 1 / 3)[0], 0.1, 1e-9);
  const c = S.novaCamada('i', { malha: m }), e = S.espelharCamada(c);
  const a = S.mapeador(c, 1, 1)(1 / 3, 1 / 3), b = S.mapeador(e, 1, 1)(2 / 3, 1 / 3); perto(a[0], b[0]); perto(a[1], b[1]);
});

test('ponto na camada é o inverso do mapeador, inclusive curvo e com malha', () => {
  const m = S.novaMalha(3, 3); m.pontos[4] = [0.05, 0.04];
  const c = S.novaCamada('i', { x: 0.45, y: 0.55, escala: 0.5, rotacao: 0.6, espelhada: true, curvatura: 0.7, eixoCurvatura: 0.3, malha: m });
  const P = 1.33, A = 1.2, f = S.mapeador(c, A, P);
  for (const [u, v] of [[0.5, 0.5], [0.2, 0.7], [0.8, 0.3]]) { const p = f(u, v), r = S.pontoNaCamada(p[0], p[1] / P, c, { aspecto: A, propFoto: P }); assert.ok(r); perto(r.u, u, 0.03); perto(r.v, v, 0.03); }
  assert.equal(S.pontoNaCamada(0.01, 0.01, c, { aspecto: A, propFoto: P }), null);
});

test('dois dedos: pinça dobra a escala, giro acumula, ponto sob os dedos não escapa', () => {
  const i = { x: 0.5, y: 0.5, escala: 0.2, rotacao: 0 };
  let g = S.gestoDoisDedos(i, [0.4, 0.5], [0.6, 0.5], [0.3, 0.5], [0.7, 0.5], 1); perto(g.escala, 0.4); perto(g.x, 0.5); perto(g.rotacao, 0);
  g = S.gestoDoisDedos(i, [0.4, 0.5], [0.6, 0.5], [0.5, 0.4], [0.5, 0.6], 1); perto(g.rotacao, Math.PI / 2); perto(g.escala, 0.2);
});

test('rasterização curva não tem costura nem buraco', () => {
  const w = 120, d = new Uint8ClampedArray(w * w * 4).fill(255), tex = S.criarTextura({ data: d, width: w, height: w });
  const m = S.novaMalha(4, 4); m.pontos[5] = [0.06, 0.03]; m.pontos[10] = [-0.04, 0.05];
  const c = S.novaCamada('i', { escala: 0.6, rotacao: 0.37, curvatura: 0.8, eixoCurvatura: 0.2, arcoCurvatura: 0.4, malha: m });
  const r = S.rasterizar(tex, c, 400, 500); let dentro = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const p = S.pontoNaCamada((x + r.x + 0.5) / 400, (y + r.y + 0.5) / 500, c, { aspecto: 1, propFoto: 1.25 });
    if (p && p.u > 0.04 && p.u < 0.96 && p.v > 0.04 && p.v < 0.96) { dentro++; assert.ok(r.data[(y * r.w + x) * 4 + 3] >= 254, `buraco em ${x},${y}`); }
  }
  assert.ok(dentro > 10000);
});

function compor(pele, tinta, op) {
  const w = 40, h = 40, img = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.set([...pele(x, y), 255], (y * w + x) * 4);
  const local = S.claridadeLocal(img, w, h), t = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) t.set([...tinta, 255], i * 4);
  S.comporTinta(img, w, h, { data: t, x: 0, y: 0, w, h }, local, op); return (x, y) => [...img.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
}
test('composição: preto nunca chapa, sombra atravessa, desbotado clareia, máscara e opacidade zero não mexem', () => {
  const clara = () => [225, 180, 155], preto = [0, 0, 0];
  const novo = compor(clara, preto, {})(20, 20), velho = compor(clara, preto, { desbotado: 1 })(20, 20);
  assert.ok(novo[0] > 8 && novo[0] < 60, `${novo}`); assert.ok(velho[0] > novo[0] + 20);
  const f = compor((x) => (x < 20 ? [225, 180, 155] : [120, 90, 75]), preto, {}); assert.ok(f(2, 20)[0] > f(37, 20)[0] + 4);
  const escura = compor(() => [85, 56, 42], [255, 220, 40], {})(20, 20); assert.ok(escura[0] < 120, 'amarelo em pele escura não acende');
  const masc = S.novaMascara(40, 40); S.pincelar(masc, [0.5, 0.5], [0.5, 0.5], 0.3, { dureza: 0.9 });
  const g = compor(clara, preto, { mascara: masc }); assert.deepEqual(g(20, 20), clara()); assert.ok(g(1, 1)[0] < 60);
  S.pincelar(masc, [0.5, 0.5], [0.5, 0.5], 0.4, { devolver: true, dureza: 0.9 }); assert.equal(masc.data[20 * 40 + 20], 0);
  assert.deepEqual(compor(clara, preto, { opacidade: 0 })(20, 20), clara());
});
