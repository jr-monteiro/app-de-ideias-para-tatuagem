// Imagens sintéticas para os testes do simulador (rodam no navegador). Nenhuma pessoa real.
function acaso(semente) { let s = semente; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }
const nova = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const blobDe = (c, tipo = 'image/jpeg', q = 0.9) => new Promise((ok) => c.toBlob(ok, tipo, q));
export const TONS = { clara: [232, 190, 164], media: [186, 132, 98], escura: [104, 68, 50] };

/** Membro (cilindro afunilado e inclinado) com volume, brilho, poros, pelos, pintas e uma tatuagem antiga. */
export function pele(tom = 'clara', { w = 1200, h = 1600, inclina = 0.1, antiga = true } = {}) {
  const c = nova(w, h), x = c.getContext('2d'), cor = TONS[tom], r = acaso(77), img = x.createImageData(w, h), d = img.data;
  const lado = 24, gw = Math.ceil(w / lado) + 2, gr = Float32Array.from({ length: gw * (Math.ceil(h / lado) + 2) }, r);
  const manchas = (a, b, e) => { a /= lado * e; b /= lado * e; const i = a | 0, j = b | 0, u = a - i, v = b - j, g = (p, q) => gr[(q * gw + p) % gr.length]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
  for (let j = 0; j < h; j++) {
    const v = j / h, cx = w * (0.5 + inclina * (v - 0.5)), R = w * (0.36 - 0.09 * v + 0.012 * Math.sin(v * 7));
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4, s = (i - cx) / R; d[o + 3] = 255;
      if (Math.abs(s) >= 1) { // parede com a sombra do braço
        const so = 1 - 0.35 * Math.exp(-Math.max(0, s - 1) * 5) * (s > 0), l = (0.92 - 0.25 * v) * so; d[o] = 122 * l; d[o + 1] = 130 * l; d[o + 2] = 128 * l; continue;
      }
      const nz = Math.sqrt(1 - s * s), dif = Math.max(0, -0.5 * s + 0.86 * nz), l = 0.3 + 0.76 * dif, esp = Math.pow(Math.max(0, -0.36 * s + 0.933 * nz), 42) * (0.55 + 0.45 * manchas(i, j, 2));
      const m = (manchas(i, j, 5) - 0.5) * 0.07 + (manchas(i, j, 1) - 0.5) * 0.035 + (r() - 0.5) * 0.05, q = l * (1 + m), quente = 1 - nz; // borda mais avermelhada
      d[o] = cor[0] * q * (1 + 0.03 * quente) + esp * 46; d[o + 1] = cor[1] * q * (1 - 0.06 * quente) + esp * 44; d[o + 2] = cor[2] * q * (1 - 0.08 * quente) + esp * 44;
    }
  }
  x.putImageData(img, 0, 0);
  x.lineWidth = 1.1; x.lineCap = 'round';
  for (let k = 0; k < 420; k++) { const a = w * (0.24 + 0.52 * r()), b = h * r(); x.strokeStyle = `rgba(40,24,16,${0.08 + 0.2 * r()})`; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 6, b + 9, a + 5 + r() * 9, b + 16 + r() * 16); x.stroke(); }
  for (let k = 0; k < 7; k++) { x.fillStyle = 'rgba(70,38,24,.5)'; x.beginPath(); x.arc(w * (0.3 + 0.4 * r()), h * r(), 2 + 3 * r(), 0, 7); x.fill(); }
  if (antiga) { // âncora preta já desbotada
    const t = nova(w, h), y = t.getContext('2d'); y.translate(w * 0.55, h * 0.8); y.scale(w / 1200, w / 1200); y.strokeStyle = y.fillStyle = tom === 'escura' ? '#2b2a2b' : '#4a4f55'; y.lineWidth = 17; y.lineCap = 'round';
    y.beginPath(); y.arc(0, -120, 24, 0, 7); y.moveTo(0, -96); y.lineTo(0, 110); y.moveTo(-56, -58); y.lineTo(56, -58); y.moveTo(-100, 34); y.quadraticCurveTo(-78, 108, 0, 112); y.quadraticCurveTo(78, 108, 100, 34); y.stroke();
    for (const s of [-1, 1]) { y.beginPath(); y.moveTo(s * 124, 50); y.lineTo(s * 100, 4); y.lineTo(s * 70, 46); y.fill(); }
    x.save(); x.globalCompositeOperation = 'multiply'; x.filter = 'blur(1.6px)'; x.globalAlpha = 0.88; x.drawImage(t, 0, 0); x.restore();
  }
  return c;
}

function rosa(x, cor) { // flash tradicional: contorno grosso, sombra pontilhada, folhas
  x.lineJoin = x.lineCap = 'round'; const preto = '#111';
  const forma = (f, preenche, lw = 9) => { x.beginPath(); f(); x.closePath(); if (preenche) { x.fillStyle = preenche; x.fill(); } x.lineWidth = lw; x.strokeStyle = preto; x.stroke(); };
  const verm = cor ? '#c62a20' : '#fff', verde = cor ? '#3d7a48' : '#fff', ouro = cor ? '#e2a52e' : '#fff';
  for (const [a, dx, dy] of [[-0.5, -165, 120], [0.55, 165, 130], [3.5, 40, 235]]) { x.save(); x.translate(dx, dy); x.rotate(a + (dx < 0 ? Math.PI : 0)); forma(() => { x.moveTo(-70, 0); x.quadraticCurveTo(0, -62, 105, 0); x.quadraticCurveTo(0, 62, -70, 0); }, verde); const g = x.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-66, 0); x.quadraticCurveTo(0, -52, 95, 0); x.closePath(); x.fill(); x.lineWidth = 5; x.beginPath(); x.moveTo(-60, 0); x.lineTo(90, 0); x.stroke(); x.restore(); }
  for (let i = 0; i < 6; i++) { x.save(); x.rotate((i * Math.PI) / 3 + 0.2); forma(() => { x.moveTo(-62, -60); x.bezierCurveTo(-125, -160, -50, -205, 0, -185); x.bezierCurveTo(60, -210, 125, -150, 62, -60); }, verm); const g = x.createRadialGradient(0, -40, 10, 0, -70, 110); g.addColorStop(0, 'rgba(0,0,0,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fill(); x.restore(); }
  for (let i = 0; i < 4; i++) { x.save(); x.rotate((i * Math.PI) / 2 + 0.6); forma(() => { x.moveTo(-40, -30); x.bezierCurveTo(-90, -95, -30, -128, 0, -112); x.bezierCurveTo(38, -128, 90, -95, 40, -30); }, verm, 8); const g = x.createRadialGradient(0, -20, 5, 0, -40, 70); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fill(); x.restore(); }
  forma(() => x.arc(0, 0, 40, 0, 7), ouro, 8); x.lineWidth = 6; x.beginPath(); x.arc(0, 4, 22, 0.4, 4.4); x.stroke();
}
function adaga(x) { // preto e cinza com degradê e traço fino
  x.lineJoin = x.lineCap = 'round'; x.strokeStyle = '#141414';
  const g = x.createLinearGradient(-34, 0, 34, 0); g.addColorStop(0, '#2a2a2a'); g.addColorStop(0.48, '#b5b5b5'); g.addColorStop(0.52, '#fff'); g.addColorStop(1, '#8d8d8d');
  x.beginPath(); x.moveTo(-34, -70); x.lineTo(34, -70); x.lineTo(26, 190); x.lineTo(0, 260); x.lineTo(-26, 190); x.closePath(); x.fillStyle = g; x.fill(); x.lineWidth = 7; x.stroke();
  x.lineWidth = 3; x.beginPath(); x.moveTo(0, -60); x.lineTo(0, 235); x.stroke();
  x.fillStyle = '#1b1b1b'; x.beginPath(); x.moveTo(-120, -92); x.quadraticCurveTo(0, -60, 120, -92); x.lineTo(112, -60); x.quadraticCurveTo(0, -36, -112, -60); x.closePath(); x.fill();
  const p = x.createLinearGradient(-22, 0, 22, 0); p.addColorStop(0, '#444'); p.addColorStop(0.5, '#e9e9e9'); p.addColorStop(1, '#666'); x.fillStyle = p; x.fillRect(-20, -210, 40, 130); x.lineWidth = 6; x.strokeRect(-20, -210, 40, 130);
  for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(-20, -195 + i * 20); x.lineTo(20, -207 + i * 20); x.stroke(); }
  x.fillStyle = '#777'; x.beginPath(); x.arc(0, -232, 25, 0, 7); x.fill(); x.stroke();
}
/** tipo 'rosa' | 'rosa-pb' | 'adaga'; papel: 'branco' | 'foto' (luz desigual) | 'nenhum' (PNG transparente) */
export function desenho(tipo = 'rosa', papel = 'branco') {
  const c = nova(900, 900), x = c.getContext('2d'), arte = nova(900, 900), y = arte.getContext('2d');
  y.translate(450, tipo === 'adaga' ? 440 : 410); y.scale(1.45, 1.45); if (tipo === 'adaga') adaga(y); else rosa(y, tipo === 'rosa');
  if (papel === 'nenhum') return arte;
  x.fillStyle = papel === 'foto' ? '#ece2cb' : '#fff'; x.fillRect(0, 0, 900, 900); x.drawImage(arte, 0, 0);
  if (papel === 'foto') { x.globalCompositeOperation = 'multiply'; const g = x.createLinearGradient(0, 0, 900, 700); g.addColorStop(0, '#fff'); g.addColorStop(1, '#8f8d88'); x.fillStyle = g; x.fillRect(0, 0, 900, 900); }
  return c;
}
