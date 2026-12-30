// Desenhos sintéticos em canvas para os testes de interface. Nenhuma foto real entra no projeto.
/** Devolve [{ name, mimeType, buffer }] para page.setInputFiles. */
export async function gerarDesenhos(page, quais = null) {
  const lista = await page.evaluate(async (quais) => {
    const T = Math.PI * 2;
    const novo = (w, h, fundo) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (fundo) { x.fillStyle = fundo; x.fillRect(0, 0, w, h); } x.lineJoin = x.lineCap = 'round'; return [c, x]; };
    const folha = (x, cx, cy, r, ang, l) => { x.save(); x.translate(cx, cy); x.rotate(ang); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(r * 0.5, -l, r, 0); x.quadraticCurveTo(r * 0.5, l, 0, 0); x.fill(); x.stroke(); x.restore(); };
    const D = {
      rosa() { const [c, x] = novo(900, 1200, '#efe4cb'); x.lineWidth = 16; x.strokeStyle = '#17110d'; x.fillStyle = '#3f7a4d'; folha(x, 450, 760, 330, 0.7, 120); folha(x, 450, 760, 330, 2.4, 120); x.beginPath(); x.moveTo(450, 700); x.quadraticCurveTo(490, 950, 430, 1130); x.stroke(); x.fillStyle = '#c8321f'; for (let k = 0; k < 7; k++) { x.beginPath(); x.ellipse(450 + 150 * Math.cos(k * T / 7), 470 + 150 * Math.sin(k * T / 7), 170, 130, k * T / 7, 0, T); x.fill(); x.stroke(); } x.fillStyle = '#e0a83a'; for (let k = 4; k > 0; k--) { x.beginPath(); x.arc(450, 470, k * 34, 0.4 * k, T * 0.86 + 0.4 * k); if (k === 4) x.fill(); x.stroke(); } return c; },
      ancora() { const [c, x] = novo(800, 1000, '#e9dcc0'); x.strokeStyle = '#1a2440'; x.lineWidth = 46; x.beginPath(); x.moveTo(400, 260); x.lineTo(400, 840); x.moveTo(240, 370); x.lineTo(560, 370); x.moveTo(150, 640); x.quadraticCurveTo(190, 850, 400, 850); x.quadraticCurveTo(610, 850, 650, 640); x.stroke(); x.beginPath(); x.arc(400, 190, 66, 0, T); x.stroke(); x.strokeStyle = '#c8321f'; x.lineWidth = 26; x.beginPath(); x.moveTo(250, 760); x.bezierCurveTo(620, 640, 200, 520, 560, 430); x.stroke(); return c; },
      caveira() { const [c, x] = novo(1000, 1100, '#f4f1ea'); x.fillStyle = '#111'; x.beginPath(); x.arc(500, 450, 340, 0, T); x.fill(); x.fillRect(320, 700, 360, 220); x.fillStyle = '#f4f1ea'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(500 + s * 140, 470, 92, 104, 0, 0, T); x.fill(); } x.beginPath(); x.moveTo(500, 590); x.lineTo(450, 680); x.lineTo(550, 680); x.fill(); for (let k = 0; k < 5; k++) x.fillRect(346 + k * 66, 780, 14, 140); return c; },
      mandala() { const [c, x] = novo(1000, 1000, '#fbfaf6'); x.strokeStyle = '#1b1b1b'; x.lineWidth = 4; x.translate(500, 500); for (let a = 1; a < 6; a++) for (let k = 0; k < 8 + a * 4; k++) { const g = k * T / (8 + a * 4); x.save(); x.rotate(g); x.beginPath(); x.moveTo(a * 78 - 40, 0); x.quadraticCurveTo(a * 78, -30, a * 78 + 44, 0); x.quadraticCurveTo(a * 78, 30, a * 78 - 40, 0); x.stroke(); x.beginPath(); x.arc(a * 78 + 52, 0, 4, 0, T); x.fill(); x.restore(); } return c; },
      ondas() { const [c, x] = novo(1400, 700, '#dfe8e4'); for (let j = 0; j < 6; j++) { x.fillStyle = ['#133a5e', '#1d5b86', '#2f82a8', '#5fb0c2', '#a5d6d3', '#e9f3ec'][j]; x.strokeStyle = '#0b1a28'; x.lineWidth = 7; x.beginPath(); x.moveTo(0, 700); for (let i = 0; i <= 14; i++) x.quadraticCurveTo(i * 100 - 50, 170 + j * 88 + (i % 2 ? 60 : -40), i * 100, 200 + j * 88); x.lineTo(1400, 700); x.fill(); x.stroke(); } return c; },
      linha() { const [c, x] = novo(700, 1300, '#ffffff'); x.strokeStyle = '#222'; x.lineWidth = 4; x.beginPath(); x.moveTo(350, 1240); x.bezierCurveTo(240, 900, 470, 700, 350, 220); x.stroke(); for (let k = 0; k < 9; k++) { const y = 300 + k * 95; const s = k % 2 ? 1 : -1; x.beginPath(); x.moveTo(350, y + 60); x.quadraticCurveTo(350 + s * 110, y - 30, 350 + s * 210, y - 20); x.quadraticCurveTo(350 + s * 130, y + 70, 350, y + 60); x.stroke(); } return c; },
      geometrico() { const [c, x] = novo(900, 900, '#f2efe8'); x.strokeStyle = '#101010'; x.lineWidth = 9; x.translate(450, 470); for (let k = 0; k < 9; k++) { x.save(); x.rotate(k * T / 9); x.strokeRect(-190, -190, 380, 380); x.restore(); } x.fillStyle = '#101010'; x.beginPath(); x.arc(0, 0, 92, 0, T); x.fill(); return c; },
      transparente() { const [c, x] = novo(700, 700, null); x.strokeStyle = '#0d0d0d'; x.lineWidth = 20; x.beginPath(); for (let k = 0; k <= 220; k++) { const a = k * 0.16; x.lineTo(350 + a * 9 * Math.cos(a), 350 + a * 9 * Math.sin(a)); } x.stroke(); return c; },
    };
    const saida = [];
    for (const nome of quais || Object.keys(D)) {
      const b = await new Promise((ok) => D[nome]().toBlob(ok, 'image/png'));
      const u = new Uint8Array(await b.arrayBuffer());
      let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192));
      saida.push([`${nome}.png`, btoa(t)]);
    }
    return saida;
  }, quais);
  return lista.map(([name, b]) => ({ name, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));
}
