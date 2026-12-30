// Motor do simulador: transforma desenho em tinta, deforma e compõe sobre a foto.
// A parte de pixels é pura (arrays), sem DOM, para rodar também em `node --test`.
//
// Além dos campos do contrato, a Camada aceita campos opcionais:
//   recorte: null | [[u,v],...]   polígono (0..1 da imagem) que isola o desenho
//   ladoCurvatura: -1..1          gira o desenho em volta do cilindro
//   arcoCurvatura: -1..1          câmera acima/abaixo: linhas em volta do membro viram arcos
// Convenções: eixoCurvatura é o ângulo do eixo do membro em relação à vertical da foto
// (0 = membro em pé). A máscara fica no espaço da FOTO: mover o desenho não a desloca.

const MEIO_PI = Math.PI / 2;
const limitar = (v, a, b) => (v < a ? a : v > b ? b : v);
const suave = (a, b, v) => {
  if (a >= b) return v >= b ? 1 : 0;
  const t = limitar((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

let contador = 0;
function novoId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `cam-${Date.now().toString(36)}-${(++contador).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function novaCamada(imagemId, extra = {}) {
  return {
    id: novoId(), imagemId, x: 0.5, y: 0.5, escala: 0.4, rotacao: 0, espelhada: false,
    opacidade: 1, malha: null, curvatura: 0, eixoCurvatura: 0, ladoCurvatura: 0, arcoCurvatura: 0,
    removerFundo: true, limiarFundo: 0.15, modo: 'cor', desbotado: 0.15, mascara: null, recorte: null,
    ...extra,
  };
}

// ---------------------------------------------------------------- recorte

export function limitesRecorte(recorte) {
  if (!recorte || recorte.length < 3) return { u0: 0, v0: 0, u1: 1, v1: 1 };
  let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
  for (const [u, v] of recorte) {
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  u0 = limitar(u0, 0, 1); v0 = limitar(v0, 0, 1); u1 = limitar(u1, 0, 1); v1 = limitar(v1, 0, 1);
  if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return { u0: 0, v0: 0, u1: 1, v1: 1 };
  return { u0, v0, u1, v1 };
}

/** altura/largura do desenho já recortado */
export function aspectoDaCamada(camada, larguraImg, alturaImg) {
  const r = limitesRecorte(camada.recorte);
  return ((r.v1 - r.v0) * alturaImg) / ((r.u1 - r.u0) * larguraImg);
}

export function pontoNoPoligono(x, y, pts) {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function ehRetangulo(pts) {
  const r = limitesRecorte(pts);
  return pts.length === 4 && pts.every(([u, v]) =>
    (Math.abs(u - r.u0) < 1e-6 || Math.abs(u - r.u1) < 1e-6) && (Math.abs(v - r.v0) < 1e-6 || Math.abs(v - r.v1) < 1e-6));
}

/** Cobertura 0..255 do polígono em w×h, com borda suave de `pena` px. */
export function mascaraPoligono(pts, w, h, pena = 2) {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, cruz = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > yc !== yj > yc) cruz.push(((xj - xi) * (yc - yi)) / (yj - yi) + xi);
    }
    cruz.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cruz.length; k += 2) {
      const a = Math.max(0, Math.ceil(cruz[k] - 0.5)), b = Math.min(w - 1, Math.floor(cruz[k + 1] - 0.5));
      if (b >= a) m.fill(255, y * w + a, y * w + b + 1);
    }
  }
  const r = Math.round(pena);
  if (r < 1) return m;
  borrarCanal(m, w, h, r);
  // a pena come só para dentro, para não trazer o que ficou fora do laço
  for (let i = 0; i < m.length; i++) m[i] = m[i] <= 128 ? 0 : Math.min(255, (m[i] - 126) * 2);
  return m;
}

function borrarCanal(m, w, h, r) {
  const n = 2 * r + 1, tmp = new Float32Array(m.length);
  for (let y = 0; y < h; y++) {
    let s = 0; const o = y * w;
    for (let x = -r; x <= r; x++) s += x >= 0 && x < w ? m[o + x] : 0;
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      s += (x + r + 1 < w ? m[o + x + r + 1] : 0) - (x - r >= 0 ? m[o + x - r] : 0);
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += y >= 0 && y < h ? tmp[y * w + x] : 0;
    for (let y = 0; y < h; y++) {
      m[y * w + x] = s / n;
      s += (y + r + 1 < h ? tmp[(y + r + 1) * w + x] : 0) - (y - r >= 0 ? tmp[(y - r) * w + x] : 0);
    }
  }
}

// ---------------------------------------------------------------- extração de tinta

function resolver(A, b) { // eliminação de Gauss com pivô
  const n = b.length, M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = M[i][c] / M[c][c];
      for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j];
    }
  }
  return M.map((l, i) => l[n] / l[i]);
}
const base2 = (x, y) => [1, x, y, x * x, x * y, y * y];

function ajustarSuperficie(cels, valor, pesos, grau) {
  const n = grau === 2 ? 6 : grau === 1 ? 3 : 1;
  const A = Array.from({ length: n }, () => new Array(n).fill(0)), B = new Array(n).fill(0);
  let soma = 0;
  cels.forEach((c, k) => {
    const p = pesos[k]; if (!p) return;
    const f = base2(c.x, c.y), v = valor(c); soma += p;
    for (let i = 0; i < n; i++) { B[i] += p * f[i] * v; for (let j = 0; j < n; j++) A[i][j] += p * f[i] * f[j]; }
  });
  for (let i = 1; i < n; i++) A[i][i] += soma * (i < 3 ? 0.002 : 0.02);
  const s = resolver(A, B);
  return s ? (x, y) => { const f = base2(x, y); let v = 0; for (let i = 0; i < n; i++) v += s[i] * f[i]; return v; } : null;
}

const mediana = (a) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

function celulas(px, w, h, dentro) {
  const lado = Math.max(4, Math.ceil(Math.max(w, h) / 30)), gx = Math.ceil(w / lado), gy = Math.ceil(h / lado);
  const passo = Math.max(1, Math.floor(lado / 12)), lista = [];
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const am = [];
    for (let y = j * lado; y < Math.min(h, (j + 1) * lado); y += passo)
      for (let x = i * lado; x < Math.min(w, (i + 1) * lado); x += passo) {
        if (dentro && dentro[y * w + x] < 128) continue;
        const o = (y * w + x) * 4; if (px[o + 3] < 200) continue;
        am.push([lum(px[o], px[o + 1], px[o + 2]) / 255, px[o] / 255, px[o + 1] / 255, px[o + 2] / 255]);
      }
    if (am.length < 3) { lista.push(null); continue; }
    am.sort((a, b) => a[0] - b[0]);
    const a = Math.floor(am.length * 0.72), b = Math.max(a + 1, Math.floor(am.length * 0.97));
    const c = [0, 0, 0, 0];
    for (let k = a; k < b; k++) for (let q = 0; q < 4; q++) c[q] += am[k][q];
    for (let q = 0; q < 4; q++) c[q] /= b - a;
    lista.push({ x: ((i + 0.5) / gx) * 2 - 1, y: ((j + 0.5) / gy) * 2 - 1, i, j, l: c[0], cor: [c[1], c[2], c[3]],
      borda: i === 0 || j === 0 || i === gx - 1 || j === gy - 1, med: am[am.length >> 1] });
  }
  return { lista, gx, gy, lado };
}

function saturacaoMatiz([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-6) return { s: 0, m: 0 };
  let m = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  m = (m * 60 + 360) % 360;
  return { s: d / mx, m };
}

/** Classifica a imagem: 'transparente' | 'papel' | 'foto' (pele ou cena) | 'escuro'. */
export function diagnosticar({ data, width: w, height: h }) {
  let transp = 0, n = 0;
  const passo = Math.max(1, Math.floor((w * h) / 40000));
  for (let i = 3; i < data.length; i += 4 * passo) { n++; if (data[i] < 128) transp++; }
  if (transp / n > 0.02) return { tipo: 'transparente' };
  const { lista } = celulas(data, w, h, null), cs = lista.filter(Boolean);
  const borda = cs.filter((c) => c.borda);
  const corM = [1, 2, 3].map((q) => mediana(borda.map((c) => c.med[q])));
  const lb = lum(...corM), sb = saturacaoMatiz(corM), dispersao = mediana(borda.map((c) => Math.abs(c.med[0] - lb)));
  if (lb < 0.32 && (sb.s < 0.3 || lb < 0.08) && dispersao < 0.08) return { tipo: 'escuro' };
  // o papel é o que há de mais claro e domina as bordas
  const claras = [...cs].sort((a, b) => b.l - a.l), corte = claras[Math.floor(claras.length * 0.04)].l;
  const papel = cs.filter((c) => c.l > corte * 0.72);
  const corP = [0, 1, 2].map((q) => mediana(papel.map((c) => c.cor[q])));
  const { s, m } = saturacaoMatiz(corP), l = lum(...corP);
  const bordaClara = borda.filter((c) => c.l > corte * 0.62).length / Math.max(1, borda.length);
  const peleClara = s > 0.17 && (m < 31 || m > 345);
  const ehPapel = l > 0.5 && s < 0.34 && !peleClara && bordaClara > 0.6;
  return { tipo: ehPapel ? 'papel' : 'foto', corFundo: corP };
}

/** Estima a cor do fundo ponto a ponto (papel com sombra, pele com volume). */
function estimarFundo(px, w, h, dentro, foto) {
  const { lista, gx, gy, lado } = celulas(px, w, h, dentro), cs = lista.filter(Boolean);
  const grade = new Float32Array(gx * gy * 3).fill(1);
  if (cs.length < 3) return { grade, gx, gy, lado };
  const topo = [...cs].sort((a, b) => b.l - a.l)[Math.floor(cs.length * 0.05)].l;
  const faixa = foto ? 0.12 : 0.07;
  let pesos = cs.map((c) => (c.l > topo * (foto ? 0.6 : 0.72) ? 1 : 0)), sup = null;
  for (let it = 0; it < 7; it++) {
    const ativos = pesos.filter(Boolean).length;
    sup = ajustarSuperficie(cs, (c) => c.l, pesos, ativos > 40 ? 2 : ativos > 12 ? 1 : 0) || sup;
    if (!sup) break;
    const f = faixa * (it < 3 ? 1.6 : 1);
    const novos = cs.map((c) => { const r = c.l - sup(c.x, c.y); return r > f ? 0.4 : r > -f ? 1 : 0; });
    if (novos.filter(Boolean).length < Math.max(3, cs.length * 0.04)) break;
    pesos = novos;
  }
  const n = pesos.filter(Boolean).length, grau = n > 40 ? 2 : n > 12 ? 1 : 0;
  const canais = [0, 1, 2].map((q) => ajustarSuperficie(cs, (c) => c.cor[q], pesos, grau) || (() => 1));
  const ins = cs.filter((_, k) => pesos[k]);
  const mn = [0, 1, 2].map((q) => Math.min(...ins.map((c) => c.cor[q])) * 0.94), mx = [0, 1, 2].map((q) => Math.max(...ins.map((c) => c.cor[q])) * 1.03);
  const perto = foto ? 0.13 : 0.045;
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const x = ((i + 0.5) / gx) * 2 - 1, y = ((j + 0.5) / gy) * 2 - 1, c = lista[j * gx + i], o = (j * gx + i) * 3;
    const f = canais.map((g, q) => limitar(g(x, y), mn[q], mx[q]));
    const lf = lum(...f);
    let usar = c && Math.abs(c.l - lf) < perto;
    if (usar) { const e = lf / Math.max(0.01, c.l); usar = c.cor.every((v, q) => Math.abs(v * e - f[q]) < (foto ? 0.07 : 0.035)); }
    for (let q = 0; q < 3; q++) grade[o + q] = usar ? c.cor[q] : f[q];
  }
  // suaviza para o fundo não copiar o desenho
  const t = new Float32Array(grade.length);
  for (let v = 0; v < 2; v++) {
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) for (let q = 0; q < 3; q++) {
      let s = 0, k = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= gx || b >= gy) continue;
        s += grade[(b * gx + a) * 3 + q]; k++;
      }
      t[(j * gx + i) * 3 + q] = s / k;
    }
    grade.set(t);
  }
  return { grade, gx, gy, lado };
}

/**
 * Transforma pixels em tinta. Entrada e saída {data, width, height}, RGBA não pré-multiplicado.
 * O desenho é "desmisturado" do fundo: cinza vira preto translúcido e a cor volta à saturação própria.
 */
export function extrairTintaPixels(img, { limiar = 0.15, modo = 'cor', removerFundo = true, dentro = null, tipo } = {}) {
  const { width: w, height: h } = img, n = w * h;
  let src = img.data;
  const diag = tipo ? { tipo } : diagnosticar(img);
  const out = new Uint8ClampedArray(n * 4), pb = modo === 'tinta';
  const gravar = (o, r, g, b, a) => {
    if (pb) { // preto e cinza: a escuridão da cor vira densidade de tinta preta
      a *= limitar(1.06 - lum(r, g, b), 0, 1); r = g = b = 0;
    }
    out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255; out[o + 3] = a * 255;
  };
  if (!removerFundo || diag.tipo === 'transparente') {
    // com transparência própria o alfa já é o recorte; o limiar só limpa véu quase invisível
    const t = removerFundo ? limiar * 0.5 : 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4; let a = src[o + 3] / 255; if (!a) continue;
      if (dentro) a *= dentro[i] / 255;
      const r = src[o] / 255, g = src[o + 1] / 255, b = src[o + 2] / 255;
      if (removerFundo) {
        // branco dentro do PNG é pele aparente, não tinta branca
        const k = 1 - Math.min(r, g, b), c = suave(0.0, 0.25, k);
        a *= c * suave(t * 0.3, t + 0.01, a);
      }
      if (pb && !removerFundo) { const l = lum(r, g, b); out[o] = out[o + 1] = out[o + 2] = l * 255; out[o + 3] = a * 255; }
      else gravar(o, r, g, b, a);
    }
    return { data: out, width: w, height: h, diagnostico: diag };
  }
  if (diag.tipo === 'escuro') { // desenho claro em fundo escuro: inverte a claridade, mantém o matiz
    const inv = new Uint8ClampedArray(src.length);
    for (let o = 0; o < src.length; o += 4) {
      const d = 255 - Math.max(src[o], src[o + 1], src[o + 2]) - Math.min(src[o], src[o + 1], src[o + 2]);
      inv[o] = src[o] + d; inv[o + 1] = src[o + 1] + d; inv[o + 2] = src[o + 2] + d; inv[o + 3] = src[o + 3];
    }
    src = inv;
  }
  const foto = diag.tipo === 'foto', F = estimarFundo(src, w, h, dentro, foto), { grade, gx, gy, lado } = F;
  const alfa = new Float32Array(n), hist = new Uint32Array(256);
  const cx = new Int32Array(w), fx = new Float32Array(w);
  for (let x = 0; x < w; x++) { const g = limitar((x + 0.5) / lado - 0.5, 0, gx - 1.001); cx[x] = Math.max(0, Math.floor(g)); fx[x] = gx > 1 ? g - cx[x] : 0; }
  const dx = gx > 1 ? 3 : 0, dy = gy > 1 ? gx * 3 : 0;
  const cor = new Float32Array(n * 3);
  for (let y = 0; y < h; y++) {
    const g = limitar((y + 0.5) / lado - 0.5, 0, gy - 1.001), cy = Math.max(0, Math.floor(g)), fy = gy > 1 ? g - cy : 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x; if (dentro && !dentro[i]) continue;
      const o = i * 4, p = (cy * gx + cx[x]) * 3, u = fx[x], q00 = (1 - u) * (1 - fy), q10 = u * (1 - fy), q01 = (1 - u) * fy, q11 = u * fy;
      let a = 0, soma = 0;
      for (let q = 0; q < 3; q++) {
        const f = grade[p + q] * q00 + grade[p + dx + q] * q10 + grade[p + dy + q] * q01 + grade[p + dx + dy + q] * q11;
        const t = Math.min(1, src[o + q] / 255 / Math.max(0.05, f));
        cor[i * 3 + q] = t; if (1 - t > a) a = 1 - t; soma += (1 - t) * (q === 0 ? 0.35 : q === 1 ? 0.5 : 0.15);
      }
      // na pele o vermelho e o azul oscilam sozinhos (rubor, veias): pesa mais a queda de claridade
      if (foto) a = Math.max(soma, a * 0.6);
      alfa[i] = a; hist[(a * 255) | 0]++;
    }
  }
  // preto de caneta ou de tatuagem fotografada raramente é preto puro: estica até a tinta cheia
  let alvo = 0;
  for (let k = 12; k < 256; k++) alvo += hist[k];
  let topo = 255;
  for (let k = 255, r = 0; k >= 12; k--) { r += hist[k]; if (r >= alvo * 0.06) { topo = k; break; } }
  const ganho = limitar(240 / Math.max(1, topo), 1, foto ? 1.6 : 1.25);
  const t = limitar(limiar, 0, 1) * 0.85, t0 = t * 0.55, t1 = t * 1.3 + 0.004;
  for (let i = 0; i < n; i++) {
    let a = alfa[i]; if (!a) continue;
    const m = suave(t0, t1, a); if (!m) continue;
    const c = i * 3, inv = 1 / a;
    const r = limitar((cor[c] - 1 + a) * inv, 0, 1), g = limitar((cor[c + 1] - 1 + a) * inv, 0, 1), b = limitar((cor[c + 2] - 1 + a) * inv, 0, 1);
    a = Math.min(1, a * ganho) * m; if (dentro) a *= dentro[i] / 255;
    gravar(i * 4, r, g, b, a);
  }
  return { data: out, width: w, height: h, diagnostico: diag };
}

/** Caixa (0..1) do que sobrou de tinta, com folga; null se vazio. */
export function caixaDaTinta({ data, width: w, height: h }, folga = 0.02) {
  const col = new Uint32Array(w), lin = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 45) { col[x]++; lin[y]++; }
  const minC = Math.max(1, h * 0.002), minL = Math.max(1, w * 0.002);
  let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
  while (x0 < w && col[x0] < minC) x0++;
  while (x1 > x0 && col[x1] < minC) x1--;
  while (y0 < h && lin[y0] < minL) y0++;
  while (y1 > y0 && lin[y1] < minL) y1--;
  if (x0 >= x1 || y0 >= y1) return null;
  return { u0: Math.max(0, x0 / w - folga), v0: Math.max(0, y0 / h - folga), u1: Math.min(1, (x1 + 1) / w + folga), v1: Math.min(1, (y1 + 1) / h + folga) };
}

// ---------------------------------------------------------------- geometria

function pesosCR(t) { // Catmull-Rom: passa exatamente pelos pontos arrastados
  const t2 = t * t, t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

/** Deslocamento suave da malha em (u,v); unidades: fração da largura da camada. */
export function deslocamentoMalha(malha, u, v) {
  if (!malha) return [0, 0];
  const { cols, linhas, pontos } = malha;
  const gx = limitar(u, 0, 1) * (cols - 1), gy = limitar(v, 0, 1) * (linhas - 1);
  const i = Math.min(cols - 2, Math.floor(gx)), j = Math.min(linhas - 2, Math.floor(gy));
  const wx = pesosCR(gx - i), wy = pesosCR(gy - j);
  // fora da borda continua a reta, para a beirada não achatar
  const pega = (a, b, q) => {
    if (a < 0) return 2 * pega(0, b, q) - pega(1, b, q);
    if (a >= cols) return 2 * pega(cols - 1, b, q) - pega(cols - 2, b, q);
    if (b < 0) return 2 * pega(a, 0, q) - pega(a, 1, q);
    if (b >= linhas) return 2 * pega(a, linhas - 1, q) - pega(a, linhas - 2, q);
    return pontos[b * cols + a][q];
  };
  let x = 0, y = 0;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
    const p = wx[a] * wy[b]; if (!p) continue;
    x += p * pega(i + a - 1, j + b - 1, 0); y += p * pega(i + a - 1, j + b - 1, 1);
  }
  return [x, y];
}

export function novaMalha(cols = 4, linhas = 4) {
  return { cols, linhas, pontos: Array.from({ length: cols * linhas }, () => [0, 0]) };
}

/** Troca a densidade da malha sem perder a forma já ajustada. */
export function reamostrarMalha(malha, cols, linhas) {
  const n = novaMalha(cols, linhas);
  if (malha) for (let j = 0; j < linhas; j++) for (let i = 0; i < cols; i++) n.pontos[j * cols + i] = deslocamentoMalha(malha, i / (cols - 1), j / (linhas - 1));
  return n;
}

/** Espelha o desenho mantendo a forma da malha presa ao corpo. */
export function espelharCamada(c) {
  const n = { ...c, espelhada: !c.espelhada };
  if (c.malha) {
    const { cols, linhas, pontos } = c.malha, p = [];
    for (let j = 0; j < linhas; j++) for (let i = 0; i < cols; i++) p.push([...pontos[j * cols + (cols - 1 - i)]]);
    n.malha = { cols, linhas, pontos: p };
  }
  return n;
}

/** Função (u,v) do desenho -> [x,y] em unidades de largura da foto. propFoto = altura/largura da foto. */
export function mapeador(c, aspecto, propFoto) {
  const w = c.escala, h = c.escala * aspecto, cr = Math.cos(c.rotacao || 0), sr = Math.sin(c.rotacao || 0);
  const X = c.x, Y = c.y * propFoto, esp = c.espelhada ? -1 : 1;
  const k = limitar(c.curvatura || 0, 0, 1), phi = c.eixoCurvatura || 0, nx = Math.cos(phi), ny = Math.sin(phi);
  const S = Math.abs((w / 2) * Math.cos((c.rotacao || 0) - phi)) + Math.abs((h / 2) * Math.sin((c.rotacao || 0) - phi));
  const curvo = k > 0.004, tm = k * MEIO_PI, R = curvo ? S / tm : 0;
  const t0 = limitar(c.ladoCurvatura || 0, -1, 1) * MEIO_PI * 0.9, st0 = Math.sin(t0), ct0 = Math.cos(t0), arco = limitar(c.arcoCurvatura || 0, -1, 1);
  return (u, v) => {
    const lx = (u - 0.5) * w * esp, ly = (v - 0.5) * h;
    let qx = lx * cr - ly * sr, qy = lx * sr + ly * cr;
    if (curvo) {
      const s = qx * nx + qy * ny, t = -qx * ny + qy * nx, th = limitar(s / R + t0, -MEIO_PI, MEIO_PI);
      const s2 = R * (Math.sin(th) - st0), t2 = t + arco * R * (ct0 - Math.cos(th));
      qx = s2 * nx - t2 * ny; qy = s2 * ny + t2 * nx;
    }
    if (c.malha) {
      const [dx, dy] = deslocamentoMalha(c.malha, u, v);
      qx += (dx * cr - dy * sr) * w; qy += (dx * sr + dy * cr) * w;
    }
    return [X + qx, Y + qy];
  };
}

/** Grade fina de vértices: {nx, ny, pos: Float64Array (x,y)} em unidades de largura da foto. */
export function gradeDaCamada(c, aspecto, propFoto, fino = 1) {
  const reta = !c.malha && !(c.curvatura > 0.004);
  const nx = reta ? 1 : Math.round(24 * fino), ny = reta ? 1 : Math.round(limitar(24 * aspecto, 10, 48) * fino);
  const f = mapeador(c, aspecto, propFoto), pos = new Float64Array((nx + 1) * (ny + 1) * 2);
  for (let j = 0, o = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = f(i / nx, j / ny); pos[o++] = p[0]; pos[o++] = p[1]; }
  return { nx, ny, pos };
}

/** Contorno (x,y em 0..1 da foto), para alças e seleção. */
export function contornoDaCamada(c, aspecto, propFoto, n = 12) {
  const f = mapeador(c, aspecto, propFoto), r = [], p = (u, v) => { const q = f(u, v); r.push([q[0], q[1] / propFoto]); };
  for (let i = 0; i < n; i++) p(i / n, 0);
  for (let i = 0; i < n; i++) p(1, i / n);
  for (let i = 0; i < n; i++) p(1 - i / n, 1);
  for (let i = 0; i < n; i++) p(0, 1 - i / n);
  return r;
}

/** Devolve {u,v} do desenho sob o ponto (x,y em 0..1 da foto), ou null. */
export function pontoNaCamada(x, y, c, { aspecto = 1, propFoto = 1 } = {}) {
  const g = gradeDaCamada(c, aspecto, propFoto, 0.5), Y = y * propFoto, { nx, ny, pos } = g;
  const tri = (a, b, d, ua, va, ub, vb, ud, vd) => {
    const ax = pos[a * 2], ay = pos[a * 2 + 1], bx = pos[b * 2], by = pos[b * 2 + 1], dx = pos[d * 2], dy = pos[d * 2 + 1];
    const det = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay); if (Math.abs(det) < 1e-14) return null;
    const s = ((x - ax) * (dy - ay) - (dx - ax) * (Y - ay)) / det, t = ((bx - ax) * (Y - ay) - (x - ax) * (by - ay)) / det;
    if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) return null;
    return { u: ua + s * (ub - ua) + t * (ud - ua), v: va + s * (vb - va) + t * (vd - va) };
  };
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1, u0 = i / nx, u1 = (i + 1) / nx, v0 = j / ny, v1 = (j + 1) / ny;
    const r = tri(a, b, d, u0, v0, u1, v0, u0, v1) || tri(e, d, b, u1, v1, u0, v1, u1, v0);
    if (r) return r;
  }
  return null;
}

/** Zoom, giro e translação de dois dedos: devolve nova {x,y,escala,rotacao}. Pontos em 0..1 da foto. */
export function gestoDoisDedos(ini, a0, b0, a1, b1, propFoto) {
  const P = propFoto, v0x = b0[0] - a0[0], v0y = (b0[1] - a0[1]) * P, v1x = b1[0] - a1[0], v1y = (b1[1] - a1[1]) * P;
  const d0 = Math.hypot(v0x, v0y) || 1e-6, d1 = Math.hypot(v1x, v1y), escala = limitar(ini.escala * (d1 / d0), 0.02, 4), f = escala / ini.escala;
  const g = Math.atan2(v1y, v1x) - Math.atan2(v0y, v0x), c = Math.cos(g) * f, s = Math.sin(g) * f;
  const m0x = (a0[0] + b0[0]) / 2, m0y = ((a0[1] + b0[1]) / 2) * P, m1x = (a1[0] + b1[0]) / 2, m1y = ((a1[1] + b1[1]) / 2) * P;
  const rx = ini.x - m0x, ry = ini.y * P - m0y;
  return { x: m1x + rx * c - ry * s, y: (m1y + rx * s + ry * c) / P, escala, rotacao: normalizarAngulo(ini.rotacao + g) };
}
export function normalizarAngulo(a) { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; }

// ---------------------------------------------------------------- textura e rasterização

/** Pré-multiplica, põe margem transparente e gera a pirâmide de reduções. */
export function criarTextura({ data, width: w, height: h }) {
  const W = w + 2, H = h + 2, d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, o = ((y + 1) * W + x + 1) * 4, a = data[s + 3] / 255;
    d[o] = data[s] * a; d[o + 1] = data[s + 1] * a; d[o + 2] = data[s + 2] * a; d[o + 3] = data[s + 3];
  }
  const niveis = [{ d, W, H, f: 1 }];
  while (Math.min(niveis.at(-1).W, niveis.at(-1).H) > 8 && niveis.length < 9) {
    const p = niveis.at(-1), nw = Math.ceil(p.W / 2), nh = Math.ceil(p.H / 2), e = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const x0 = x * 2, x1 = Math.min(p.W - 1, x0 + 1), y0 = y * 2, y1 = Math.min(p.H - 1, y0 + 1), o = (y * nw + x) * 4;
      const a = (y0 * p.W + x0) * 4, b = (y0 * p.W + x1) * 4, c = (y1 * p.W + x0) * 4, g = (y1 * p.W + x1) * 4;
      for (let q = 0; q < 4; q++) e[o + q] = (p.d[a + q] + p.d[b + q] + p.d[c + q] + p.d[g + q]) / 4;
    }
    niveis.push({ d: e, W: nw, H: nh, f: p.f / 2 });
  }
  return { w, h, niveis };
}

function amostrar(n, x, y, r) { // bilinear; fora = transparente
  x -= 0.5; y -= 0.5;
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, { d, W, H } = n;
  r[0] = r[1] = r[2] = r[3] = 0;
  for (let j = 0; j < 2; j++) {
    const yy = yi + j; if (yy < 0 || yy >= H) continue;
    const wy = j ? fy : 1 - fy;
    for (let i = 0; i < 2; i++) {
      const xx = xi + i; if (xx < 0 || xx >= W) continue;
      const p = wy * (i ? fx : 1 - fx), o = (yy * W + xx) * 4;
      r[0] += d[o] * p; r[1] += d[o + 1] * p; r[2] += d[o + 2] * p; r[3] += d[o + 3] * p;
    }
  }
}

/**
 * Desenha a textura deformada num buffer RGBA pré-multiplicado, só na caixa ocupada.
 * Cada pixel busca sua própria amostra (sem recorte por triângulo), por isso não há costura.
 */
export function rasterizar(tex, c, larg, alt, { margem = 0, fino = true } = {}) {
  const g = gradeDaCamada(c, tex.h / tex.w, alt / larg), { nx, ny, pos } = g;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.length; i += 2) {
    const x = pos[i] * larg, y = pos[i + 1] * larg; pos[i] = x; pos[i + 1] = y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  x0 = Math.max(0, Math.floor(x0) - margem); y0 = Math.max(0, Math.floor(y0) - margem);
  x1 = Math.min(larg, Math.ceil(x1) + margem); y1 = Math.min(alt, Math.ceil(y1) + margem);
  const w = x1 - x0, h = y1 - y0; if (!(w > 0 && h > 0)) return null;
  const buf = new Uint8ClampedArray(w * h * 4);
  const lod = Math.max(0, Math.log2(tex.w / Math.max(1, c.escala * larg)));
  const L0 = Math.min(tex.niveis.length - 1, fino ? Math.floor(lod) : Math.round(lod)), L1 = Math.min(tex.niveis.length - 1, L0 + 1);
  const mix = fino ? limitar(lod - L0, 0, 1) : 0, A = tex.niveis[L0], B = tex.niveis[L1], r = [0, 0, 0, 0], r2 = [0, 0, 0, 0];
  const tri = (ia, ib, ic, ua, va, ub, vb, uc, vc) => {
    const ax = pos[ia * 2] - x0, ay = pos[ia * 2 + 1] - y0, bx = pos[ib * 2] - x0, by = pos[ib * 2 + 1] - y0, cx = pos[ic * 2] - x0, cy = pos[ic * 2 + 1] - y0;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(det) < 1e-7) return;
    const ma = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), mb = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const dsx = (cy - ay) / det, dtx = -(by - ay) / det, dsy = -(cx - ax) / det, dty = (bx - ax) / det, E = 1e-4;
    const du = dsx * (ub - ua) + dtx * (uc - ua), dv = dsx * (vb - va) + dtx * (vc - va);
    for (let y = ma; y <= mb; y++) {
      const py = y + 0.5 - ay, s0 = (0.5 - ax) * dsx + py * dsy, t0 = (0.5 - ax) * dtx + py * dty;
      // intervalo de x em que s>=0, t>=0, s+t<=1
      let lo = 0, hi = w - 1;
      const corta = (k, m) => { // k + m*x >= -E
        if (Math.abs(m) < 1e-12) { if (k < -E) hi = -1; return; }
        const x = (-E - k) / m; if (m > 0) lo = Math.max(lo, Math.ceil(x)); else hi = Math.min(hi, Math.floor(x));
      };
      corta(s0, dsx); corta(t0, dtx); corta(1 - s0 - t0, -dsx - dtx);
      if (hi < lo) continue;
      const s = s0 + lo * dsx, t = t0 + lo * dtx;
      let u = ua + s * (ub - ua) + t * (uc - ua), v = va + s * (vb - va) + t * (vc - va), o = (y * w + lo) * 4;
      for (let x = lo; x <= hi; x++, o += 4, u += du, v += dv) {
        const tx = u * tex.w + 1, ty = v * tex.h + 1;
        amostrar(A, tx * A.f, ty * A.f, r);
        if (mix > 0.02) { amostrar(B, tx * B.f, ty * B.f, r2); for (let q = 0; q < 4; q++) r[q] += (r2[q] - r[q]) * mix; }
        buf[o] = r[0]; buf[o + 1] = r[1]; buf[o + 2] = r[2]; buf[o + 3] = r[3];
      }
    }
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1, u0 = i / nx, u1 = (i + 1) / nx, v0 = j / ny, v1 = (j + 1) / ny;
    tri(a, b, d, u0, v0, u1, v0, u0, v1); tri(e, d, b, u1, v1, u0, v1, u1, v0);
  }
  return { data: buf, x: x0, y: y0, w, h };
}

function borrarTinta(buf, w, h, sigma) {
  if (sigma < 0.25) return;
  const r = Math.min(8, Math.max(1, Math.ceil(sigma * 2.2))), k = []; let s = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); s += v; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const linha = new Float32Array((Math.max(w, h) + 2 * r) * 4);
  const passar = (n, m, salto, pulo) => {
    for (let j = 0; j < m; j++) {
      linha.fill(0); let o = j * pulo, tem = false;
      for (let i = 0, q = r * 4; i < n; i++, o += salto, q += 4) if (buf[o + 3]) { tem = true; linha[q] = buf[o]; linha[q + 1] = buf[o + 1]; linha[q + 2] = buf[o + 2]; linha[q + 3] = buf[o + 3]; }
      if (!tem) continue;
      o = j * pulo;
      for (let i = 0; i < n; i++, o += salto) {
        let a = 0, b = 0, c = 0, d = 0;
        for (let t = 0, q = i * 4; t < k.length; t++, q += 4) { const p = k[t]; a += linha[q] * p; b += linha[q + 1] * p; c += linha[q + 2] * p; d += linha[q + 3] * p; }
        buf[o] = a; buf[o + 1] = b; buf[o + 2] = c; buf[o + 3] = d;
      }
    }
  };
  passar(w, h, 4, w * 4); passar(h, w, w * 4, 4);
}

// ---------------------------------------------------------------- composição

/** Claridade média da vizinhança: separa volume da pele de brilho e textura finos. */
export function claridadeLocal(data, w, h) {
  const lado = Math.max(4, Math.round(Math.max(w, h) / 70)), gx = Math.ceil(w / lado), gy = Math.ceil(h / lado), g = new Float32Array(gx * gy), n = new Uint32Array(gx * gy);
  for (let y = 0; y < h; y++) { const j = (y / lado) | 0; for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, c = j * gx + ((x / lado) | 0); g[c] += lum(data[o], data[o + 1], data[o + 2]); n[c]++; } }
  for (let i = 0; i < g.length; i++) g[i] /= n[i];
  borrarCanal2(g, gx, gy);
  return { g, gx, gy, lado };
}
function borrarCanal2(g, w, h) {
  const t = new Float32Array(g.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; const p = (i ? 1 : 2) * (j ? 1 : 2); s += g[b * w + a] * p; k += p; }
    t[y * w + x] = s / k;
  }
  g.set(t);
}

function ruido(x, y) { // manchas suaves e estáveis, para a tinta não ficar chapada
  const h = (a, b) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

/** Aplica a tinta (buffer pré-multiplicado) sobre `px`, como pigmento sob a pele. */
export function comporTinta(px, larg, alt, tinta, local, { opacidade = 1, desbotado = 0, mascara = null } = {}) {
  const { data: t, x: x0, y: y0, w, h } = tinta, d = limitar(desbotado, 0, 1);
  // tatuagem preta fotografada fica em torno de 10-15% da claridade da pele; com o tempo clareia e azula
  const piso = 0.1 + 0.17 * d, pr = piso * 0.82, pg = piso * 1.0, pb = piso * 1.12;
  const forca = limitar(opacidade, 0, 1) * (1 - 0.24 * d), sat = 0.86 - 0.34 * d, mancha = 0.05 + 0.12 * d, escR = 260 / larg;
  const { g, gx, gy, lado } = local;
  for (let y = 0; y < h; y++) {
    const Y = y + y0, vy = limitar((Y + 0.5) / lado - 0.5, 0, Math.max(0, gy - 1.001)), jy = Math.floor(vy), fy = vy - jy, j2 = Math.min(gy - 1, jy + 1);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, a0 = t[o + 3]; if (a0 < 2) continue;
      const X = x + x0; let a = (a0 / 255) * forca;
      if (mascara) a *= 1 - lerMascara(mascara, (X + 0.5) / larg, (Y + 0.5) / alt);
      if (a <= 0.002) continue;
      a *= 1 - mancha * ruido(X * escR, Y * escR);
      let ir = t[o] / a0, ig = t[o + 1] / a0, ib = t[o + 2] / a0; // 0..1
      const li = lum(ir, ig, ib), croma = Math.max(ir, ig, ib) - Math.min(ir, ig, ib);
      ir = li + (ir - li) * sat; ig = li + (ig - li) * sat; ib = li + (ib - li) * sat;
      ir = pr + (1 - pr) * ir; ig = pg + (1 - pg) * ig; ib = pb + (1 - pb) * ib;
      const p = (Y * larg + X) * 4, sr = px[p], sg = px[p + 1], sb = px[p + 2], ls = lum(sr, sg, sb);
      const vx = limitar((X + 0.5) / lado - 0.5, 0, Math.max(0, gx - 1.001)), ix = Math.floor(vx), fx = vx - ix, i2 = Math.min(gx - 1, ix + 1);
      const loc = (g[jy * gx + ix] * (1 - fx) + g[jy * gx + i2] * fx) * (1 - fy) + (g[j2 * gx + ix] * (1 - fx) + g[j2 * gx + i2] * fx) * fy;
      // pigmento claro/colorido também devolve luz: parte cobre, modulada pela claridade da pele
      const kc = 0.42 * croma, cob = ls * 1.08;
      let r = sr * ir * (1 - kc) + cob * ir * kc, gg = sg * ig * (1 - kc) + cob * ig * kc, b = sb * ib * (1 - kc) + cob * ib * kc;
      // textura e brilho são da superfície da pele: passam por cima da tinta
      const det = ls - loc, sup = (det > 0 ? det * 0.42 : det * 0.12) + suave(170, 255, ls) * 16;
      r += sup; gg += sup; b += sup * 0.97;
      px[p] = sr + (r - sr) * a; px[p + 1] = sg + (gg - sg) * a; px[p + 2] = sb + (b - sb) * a;
    }
  }
}

// ---------------------------------------------------------------- máscara (borracha), no espaço da foto

export function novaMascara(larg, alt, maximo = 1000) {
  const f = Math.min(1, maximo / Math.max(larg, alt)), w = Math.max(1, Math.round(larg * f)), h = Math.max(1, Math.round(alt * f));
  return { data: new Uint8Array(w * h), w, h };
}
export function copiarMascara(m) { return { data: m.data.slice(), w: m.w, h: m.h }; }
function lerMascara(m, u, v) {
  const x = limitar(u * m.w - 0.5, 0, m.w - 1), y = limitar(v * m.h - 0.5, 0, m.h - 1), i = x | 0, j = y | 0, fx = x - i, fy = y - j;
  const i2 = Math.min(m.w - 1, i + 1), j2 = Math.min(m.h - 1, j + 1), d = m.data;
  return ((d[j * m.w + i] * (1 - fx) + d[j * m.w + i2] * fx) * (1 - fy) + (d[j2 * m.w + i] * (1 - fx) + d[j2 * m.w + i2] * fx) * fy) / 255;
}
/** Traço de borracha entre dois pontos (0..1 da foto). raio em fração da largura. devolver=true recupera. */
export function pincelar(m, a, b, raio, { devolver = false, dureza = 0.6 } = {}) {
  const ax = a[0] * m.w, ay = a[1] * m.h, bx = b[0] * m.w, by = b[1] * m.h, R = Math.max(0.75, raio * m.w), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(m.w - 1, Math.ceil(Math.max(ax, bx) + R));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(m.h - 1, Math.ceil(Math.max(ay, by) + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay, t = L ? limitar((px * dx + py * dy) / L, 0, 1) : 0;
    const v = (1 - suave(R * dureza, R, Math.hypot(px - t * dx, py - t * dy))) * 255, o = y * m.w + x;
    if (devolver) m.data[o] = Math.min(m.data[o], 255 - v); else m.data[o] = Math.max(m.data[o], v);
  }
}

// ---------------------------------------------------------------- parte com canvas

function novoCanvas(w, h) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}
const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });

function pixelsDe(bitmap, r, maximo) {
  const bw = bitmap.naturalWidth || bitmap.videoWidth || bitmap.width, bh = bitmap.naturalHeight || bitmap.height;
  const sw = Math.max(1, (r.u1 - r.u0) * bw), sh = Math.max(1, (r.v1 - r.v0) * bh), f = Math.min(1, maximo / Math.max(sw, sh));
  const w = Math.max(2, Math.round(sw * f)), h = Math.max(2, Math.round(sh * f)), c = novoCanvas(w, h), x = ctx2d(c);
  x.imageSmoothingQuality = 'high'; x.drawImage(bitmap, r.u0 * bw, r.v0 * bh, sw, sh, 0, 0, w, h);
  const img = x.getImageData(0, 0, w, h); c.width = c.height = 0;
  return img;
}

const diags = new WeakMap();
/** Diagnóstico da imagem inteira (memorizado): {tipo, corFundo}. */
export function diagnosticarImagem(bitmap) {
  let d = diags.get(bitmap);
  if (!d) { d = diagnosticar(pixelsDe(bitmap, limitesRecorte(null), 500)); diags.set(bitmap, d); }
  return d;
}

function tintaPixels(bitmap, { limiar, modo, removerFundo = true, recorte = null, maximo = 1400 }) {
  const r = limitesRecorte(recorte), img = pixelsDe(bitmap, r, maximo), tipo = diagnosticarImagem(bitmap).tipo;
  let dentro = null;
  if (recorte && recorte.length >= 3 && !ehRetangulo(recorte)) {
    const pts = recorte.map(([u, v]) => [((u - r.u0) / (r.u1 - r.u0)) * img.width, ((v - r.v0) / (r.v1 - r.v0)) * img.height]);
    dentro = mascaraPoligono(pts, img.width, img.height, Math.max(1, Math.max(img.width, img.height) * 0.006));
  }
  return extrairTintaPixels(img, { limiar, modo, removerFundo, dentro, tipo });
}

/** Contrato: devolve canvas com alfa. Opções extras: recorte, removerFundo, maximo. */
export function extrairTinta(bitmap, opcoes = {}) {
  const t = tintaPixels(bitmap, { limiar: 0.15, modo: 'cor', ...opcoes }), c = novoCanvas(t.width, t.height);
  c.getContext('2d').putImageData(new ImageData(t.data, t.width, t.height), 0, 0);
  return c;
}

/** Retângulo justo em volta do desenho, para as alças não ficarem longe dele; null se não valer a pena. */
export function sugerirRecorte(bitmap, limiar = 0.15) {
  const tipo = diagnosticarImagem(bitmap).tipo; if (tipo === 'foto') return null;
  const cx = caixaDaTinta(tintaPixels(bitmap, { limiar, modo: 'cor', maximo: 500 })); if (!cx) return null;
  if ((cx.u1 - cx.u0) * (cx.v1 - cx.v0) > 0.94) return null;
  return [[cx.u0, cx.v0], [cx.u1, cx.v0], [cx.u1, cx.v1], [cx.u0, cx.v1]];
}

const texturas = new WeakMap(); // bitmap -> Map(chave -> textura)
function texturaDaCamada(bitmap, c, maximo) {
  let m = texturas.get(bitmap); if (!m) texturas.set(bitmap, (m = new Map()));
  const base = `${c.removerFundo !== false}|${(+c.limiarFundo).toFixed(3)}|${c.modo}|${c.recorte ? c.recorte.map((p) => p.map((v) => v.toFixed(4))).join(';') : ''}`;
  // uma versão maior já pronta serve para a prévia
  for (const mx of maximo < 1400 ? [1400, maximo] : [1400]) { const t = m.get(`${mx}|${base}`); if (t) { m.delete(`${mx}|${base}`); m.set(`${mx}|${base}`, t); return t; } }
  const t = criarTextura(tintaPixels(bitmap, { limiar: c.limiarFundo, modo: c.modo, removerFundo: c.removerFundo !== false, recorte: c.recorte, maximo }));
  m.set(`${maximo}|${base}`, t);
  while (m.size > 3) m.delete(m.keys().next().value);
  return t;
}

const fotos = new WeakMap(); // foto -> [{w,h,data,local}]
function fotoEm(foto, w, h) {
  let l = fotos.get(foto); if (!l) fotos.set(foto, (l = []));
  let e = l.find((i) => i.w === w && i.h === h);
  if (!e) {
    const c = novoCanvas(w, h), x = ctx2d(c); x.imageSmoothingQuality = 'high'; x.drawImage(foto, 0, 0, w, h);
    const data = x.getImageData(0, 0, w, h).data; c.width = c.height = 0;
    e = { w, h, data, local: claridadeLocal(data, w, h) }; l.push(e); if (l.length > 3) l.shift();
  }
  return e;
}
export function esquecerFoto(foto) { fotos.delete(foto); }

/**
 * Desenha foto + camadas no canvas. qualidade: 'total' (padrão, resolução da foto) ou número = maior lado da prévia.
 * `recursos`: Map imagemId -> ImageBitmap. Máscara: camada.mascara já decodificada {data,w,h},
 * ou recursos.get('mascara:'+camada.id) quando a camada guarda Blob (ver carregarMascara).
 */
export function renderizar(canvas, foto, camadas, recursos, { selecionada = null, qualidade = 'total', texturaMax } = {}) {
  const fw = foto.naturalWidth || foto.width, fh = foto.naturalHeight || foto.height;
  const f = qualidade === 'total' ? 1 : Math.min(1, qualidade / Math.max(fw, fh)), w = Math.max(1, Math.round(fw * f)), h = Math.max(1, Math.round(fh * f));
  const base = fotoEm(foto, w, h), img = new ImageData(new Uint8ClampedArray(base.data), w, h), total = f === 1 || qualidade === 'total';
  for (const c of camadas) {
    const bmp = recursos.get(c.imagemId); if (!bmp || c.opacidade <= 0) continue;
    const tex = texturaDaCamada(bmp, c, texturaMax || 1400), sigma = w * (0.0004 + 0.0013 * (c.desbotado || 0));
    const tinta = rasterizar(tex, c, w, h, { margem: Math.ceil(sigma * 2.5) + 1, fino: total }); if (!tinta) continue;
    borrarTinta(tinta.data, tinta.w, tinta.h, sigma);
    const mascara = c.mascara && c.mascara.data ? c.mascara : recursos.get('mascara:' + c.id) || null;
    comporTinta(img.data, w, h, tinta, base.local, { opacidade: c.opacidade, desbotado: c.desbotado, mascara });
  }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const x = canvas.getContext('2d'); x.putImageData(img, 0, 0);
  const s = selecionada && camadas.find((c) => c.id === selecionada), sb = s && recursos.get(s.imagemId);
  if (sb) {
    const pts = contornoDaCamada(s, aspectoDaCamada(s, sb.naturalWidth || sb.width, sb.naturalHeight || sb.height), h / w);
    x.save(); x.strokeStyle = '#efe6d2'; x.lineWidth = Math.max(1.5, w / 500); x.beginPath();
    pts.forEach(([a, b], i) => (i ? x.lineTo(a * w, b * h) : x.moveTo(a * w, b * h))); x.closePath(); x.stroke(); x.restore();
  }
  return canvas;
}

/** Máscara -> PNG (alfa = apagado) e de volta. */
export function mascaraParaBlob(m) {
  const c = novoCanvas(m.w, m.h), img = new ImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) img.data[i * 4 + 3] = m.data[i];
  c.getContext('2d').putImageData(img, 0, 0);
  if (c.convertToBlob) return c.convertToBlob({ type: 'image/png' });
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('Não foi possível gravar a máscara.'))), 'image/png'));
}
export async function carregarMascara(blob) {
  const b = await abrirBitmap(blob), c = novoCanvas(b.width, b.height), x = ctx2d(c); x.drawImage(b, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, m = { data: new Uint8Array(c.width * c.height), w: c.width, h: c.height };
  for (let i = 0; i < m.data.length; i++) m.data[i] = d[i * 4 + 3];
  b.close?.(); return m;
}

/** Decodifica um Blob de imagem, com alternativa para navegadores sem createImageBitmap de Blob. */
export async function abrirBitmap(blob) {
  if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(blob); } catch { /* tenta pelo <img> */ } }
  const url = URL.createObjectURL(blob);
  try { const i = new Image(); i.src = url; await i.decode(); const c = novoCanvas(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); return c; }
  finally { URL.revokeObjectURL(url); }
}

/** Marca discreta de simulação no canto da imagem exportada. */
export function marcar(canvas, texto = 'simulação') {
  const x = canvas.getContext('2d'), t = Math.max(12, Math.round(canvas.width * 0.022));
  x.save(); x.font = `500 ${t}px system-ui, sans-serif`; x.textAlign = 'right'; x.textBaseline = 'bottom';
  x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = t * 0.3; x.fillStyle = 'rgba(255,255,255,.72)';
  x.fillText(texto, canvas.width - t * 0.8, canvas.height - t * 0.7); x.restore();
}
