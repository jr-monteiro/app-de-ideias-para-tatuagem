// Funções puras do reconhecimento: sem DOM, sem modelo, testáveis no Node.
// Usadas tanto pelo worker (ia-worker.js) quanto pela tela (ia.js).

export const LADO = 224;
const MEDIA = [0.48145466, 0.4578275, 0.40821073];
const DESVIO = [0.26862954, 0.26130258, 0.27577711];

/* ------------------------------------------------------------------ */
/* Pré-processamento: igual ao do treino (Pillow, bicúbica com antialias) */
/* ------------------------------------------------------------------ */

function bicubica(x) {
  x = Math.abs(x);
  if (x < 1) return (1.5 * x - 2.5) * x * x + 1;
  if (x < 2) return ((-0.5 * x + 2.5) * x - 4) * x + 2;
  return 0;
}

function pesosDe(entrada, saida) {
  const escala = entrada / saida;
  const f = Math.max(escala, 1);
  const suporte = 2 * f;
  const tam = Math.ceil(suporte) * 2 + 1;
  const inicio = new Int32Array(saida);
  const qtd = new Int32Array(saida);
  const pesos = new Float64Array(saida * tam);
  for (let i = 0; i < saida; i++) {
    const centro = (i + 0.5) * escala;
    const a = Math.max(0, Math.trunc(centro - suporte + 0.5));
    const b = Math.min(entrada, Math.trunc(centro + suporte + 0.5));
    let soma = 0;
    for (let j = a; j < b; j++) {
      const p = bicubica((j - centro + 0.5) / f);
      pesos[i * tam + j - a] = p;
      soma += p;
    }
    for (let j = 0; j < b - a; j++) pesos[i * tam + j] /= soma;
    inicio[i] = a;
    qtd[i] = b - a;
  }
  return { inicio, qtd, pesos, tam };
}

/** Pixels RGBA -> RGB sobre branco (PNG transparente é comum em desenho de flash). */
export function paraRgb(rgba) {
  const n = rgba.length / 4;
  const rgb = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3];
    for (let c = 0; c < 3; c++) {
      const v = rgba[i * 4 + c];
      rgb[i * 3 + c] = a === 255 ? v : (v * a + 255 * (255 - a)) / 255;
    }
  }
  return rgb;
}

/** Redimensiona RGB para nl x na, em dois passos com arredondamento, como o Pillow. */
export function redimensionar(rgb, l, a, nl, na) {
  if (l === nl && a === na) return rgb;
  const h = pesosDe(l, nl);
  const meio = new Uint8ClampedArray(nl * a * 3);
  for (let y = 0; y < a; y++) {
    for (let x = 0; x < nl; x++) {
      let r = 0, g = 0, b = 0;
      const base = x * h.tam;
      let o = (y * l + h.inicio[x]) * 3;
      for (let k = 0; k < h.qtd[x]; k++, o += 3) {
        const p = h.pesos[base + k];
        r += rgb[o] * p; g += rgb[o + 1] * p; b += rgb[o + 2] * p;
      }
      const d = (y * nl + x) * 3;
      meio[d] = r; meio[d + 1] = g; meio[d + 2] = b;
    }
  }
  const v = pesosDe(a, na);
  const fim = new Uint8ClampedArray(nl * na * 3);
  for (let y = 0; y < na; y++) {
    const base = y * v.tam;
    for (let x = 0; x < nl; x++) {
      let r = 0, g = 0, b = 0;
      let o = (v.inicio[y] * nl + x) * 3;
      for (let k = 0; k < v.qtd[y]; k++, o += nl * 3) {
        const p = v.pesos[base + k];
        r += meio[o] * p; g += meio[o + 1] * p; b += meio[o + 2] * p;
      }
      const d = (y * nl + x) * 3;
      fim[d] = r; fim[d + 1] = g; fim[d + 2] = b;
    }
  }
  return fim;
}

// Arredondamento do Python (metade vai para o par), usado pelo corte central do torchvision.
function arredondarPar(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

function gravar(tensor, desloc, rgb, l, x0, y0, larg, alt, dx, dy) {
  const plano = LADO * LADO;
  for (let y = 0; y < alt; y++) {
    for (let x = 0; x < larg; x++) {
      const o = ((y + y0) * l + x + x0) * 3;
      const d = desloc + (y + dy) * LADO + x + dx;
      for (let c = 0; c < 3; c++) tensor[d + c * plano] = (rgb[o + c] / 255 - MEDIA[c]) / DESVIO[c];
    }
  }
}

/** Corte central: exatamente a transformação de avaliação do CLIP. */
export function visaoCorte(rgb, l, a, tensor, desloc = 0) {
  const menor = Math.min(l, a);
  const nl = l <= a ? LADO : Math.trunc((LADO * l) / menor);
  const na = l <= a ? Math.trunc((LADO * a) / menor) : LADO;
  const r = redimensionar(rgb, l, a, nl, na);
  gravar(tensor, desloc, r, nl, arredondarPar((nl - LADO) / 2), arredondarPar((na - LADO) / 2), LADO, LADO, 0, 0);
}

/** Imagem inteira com margens na cor média da borda: não perde desenho comprido. */
export function visaoInteira(rgb, l, a, tensor, desloc = 0) {
  const f = LADO / Math.max(l, a);
  const nl = Math.max(1, Math.round(l * f));
  const na = Math.max(1, Math.round(a * f));
  const r = redimensionar(rgb, l, a, nl, na);
  const soma = [0, 0, 0];
  let n = 0;
  const somar = (x, y) => {
    const o = (y * nl + x) * 3;
    soma[0] += r[o]; soma[1] += r[o + 1]; soma[2] += r[o + 2]; n++;
  };
  for (let x = 0; x < nl; x++) { somar(x, 0); somar(x, na - 1); }
  for (let y = 0; y < na; y++) { somar(0, y); somar(nl - 1, y); }
  const plano = LADO * LADO;
  for (let c = 0; c < 3; c++) {
    tensor.fill((soma[c] / n / 255 - MEDIA[c]) / DESVIO[c], desloc + c * plano, desloc + (c + 1) * plano);
  }
  gravar(tensor, desloc, r, nl, 0, 0, nl, na, (LADO - nl) >> 1, (LADO - na) >> 1);
}

/**
 * Entradas do modelo: corte central e, se a imagem não for quase quadrada, também a inteira.
 * Vão uma por vez (e não num lote) porque a quantização dinâmica calcula a faixa por chamada.
 */
export function prepararVisoes(rgb, l, a) {
  const nova = () => new Float32Array(3 * LADO * LADO);
  const corte = nova();
  visaoCorte(rgb, l, a, corte);
  if (Math.max(l, a) / Math.min(l, a) <= 1.12) return [corte];
  const inteira = nova();
  visaoInteira(rgb, l, a, inteira);
  return [corte, inteira];
}

export function normalizarVetor(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s) || 1;
  const r = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) r[i] = v[i] / n;
  return r;
}

export function mediaVetores(lista) {
  const r = new Float32Array(lista[0].length);
  for (const v of lista) for (let i = 0; i < r.length; i++) r[i] += v[i];
  return normalizarVetor(r);
}

export function produto(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

/* ------------------------------------------------------------------ */
/* Cor, por estatística de pixels                                      */
/* ------------------------------------------------------------------ */

function paraLab(r, g, b) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  r = lin(r / 255); g = lin(g / 255); b = lin(b / 255);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/**
 * Tinta preta ou cinza só puxa a cor da pele (ou do papel) em direção ao cinza: no plano de
 * cor, o pixel fica no caminho entre o cinza neutro e o fundo, seja qual for o tom de pele.
 * Tinta colorida sai desse caminho. Medir essa distância evita tomar pele por cor.
 * @returns {{colorida:number,'preto-cinza':number,preto:number, tinta:number}} probabilidades
 *          que somam 1; `tinta` é a fração da imagem ocupada por tinta.
 */
export function analisarCor(rgb, l, a) {
  const f = Math.min(1, 256 / Math.max(l, a));
  const nl = Math.max(1, Math.round(l * f));
  const na = Math.max(1, Math.round(a * f));
  const px = redimensionar(rgb, l, a, nl, na);
  const fundo = corDoFundo(px, nl, na);
  const [L0, a0, b0] = paraLab(...fundo);
  // Pele em sombra fica mais saturada: o caminho vai um pouco além da cor do fundo.
  const ax = a0 * 1.35, bx = b0 * 1.35;
  const comp = ax * ax + bx * bx;

  const n = nl * na;
  const razao = new Float32Array(n); // claridade relativa ao fundo
  const desvio = new Float32Array(n); // distância até o caminho cinza-fundo
  for (let i = 0; i < n; i++) {
    const [L, A, B] = paraLab(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    razao[i] = L / Math.max(L0, 1);
    const t = comp > 1 ? Math.min(1, Math.max(0, (A * ax + B * bx) / comp)) : 0;
    desvio[i] = Math.hypot(A - t * ax, B - t * bx);
  }
  let peso = 0, tinta = 0, cor = 0, escuro = 0, sombra = 0;
  for (let y = 1; y < na - 1; y++) {
    for (let x = 1; x < nl - 1; x++) {
      const i = y * nl + x;
      // O desenho costuma estar no centro; roupa e parede, nas bordas.
      const dx = (x / nl - 0.5) * 2, dy = (y / na - 0.5) * 2;
      const p = Math.exp(-1.2 * (dx * dx + dy * dy));
      peso += p;
      const c = Math.min(1, Math.max(0, (desvio[i] - 14) / 12));
      const neutra = razao[i] < 0.8;
      if (!neutra && !c) continue;
      tinta += neutra ? p : p * c;
      cor += p * c;
      if (!neutra || c > 0.5) continue;
      if (razao[i] < 0.42) { escuro += p; continue; }
      // Meio-tom só conta como sombreado longe de bordas: a borda de um traço
      // preto também passa pelo cinza.
      const grad = Math.abs(razao[i + 1] - razao[i - 1]) + Math.abs(razao[i + nl] - razao[i - nl]);
      if (grad < 0.2) sombra += p;
    }
  }
  const area = tinta / (peso || 1);
  if (area < 0.004) return { colorida: 1 / 3, 'preto-cinza': 1 / 3, preto: 1 / 3, tinta: area };
  const fc = cor / tinta;
  const fs = sombra / (sombra + escuro || 1);
  const pCor = logistica((fc - 0.047) * 70);
  const pCinza = logistica((fs - 0.37) * 10);
  return {
    colorida: pCor,
    'preto-cinza': (1 - pCor) * pCinza,
    preto: (1 - pCor) * (1 - pCinza),
    tinta: area,
    fracaoCor: fc,
    fracaoSombra: fs,
  };
}

const logistica = (x) => 1 / (1 + Math.exp(-x));

/** Cor de pele ou papel: a cor mais comum entre as regiões claras. */
function corDoFundo(px, l, a) {
  const n = l * a;
  const luz = new Float32Array(n);
  for (let i = 0; i < n; i++) luz[i] = 0.3 * px[i * 3] + 0.59 * px[i * 3 + 1] + 0.11 * px[i * 3 + 2];
  const ord = Float32Array.from(luz).sort();
  const corte = ord[Math.floor(n * 0.45)];
  const caixas = new Map();
  for (let i = 0; i < n; i++) {
    if (luz[i] < corte) continue;
    const x = ((i % l) / l - 0.5) * 2, y = (Math.floor(i / l) / a - 0.5) * 2;
    const p = Math.exp(-0.8 * (x * x + y * y));
    const k = ((px[i * 3] >> 4) << 8) | ((px[i * 3 + 1] >> 4) << 4) | (px[i * 3 + 2] >> 4);
    caixas.set(k, (caixas.get(k) || 0) + p);
  }
  // Soma cada caixa com as vizinhas para não depender da divisão da grade.
  let melhor = 0, chave = 0xfff;
  for (const k of caixas.keys()) {
    const R = k >> 8, G = (k >> 4) & 15, B = k & 15;
    let s = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let m = -1; m <= 1; m++) {
      const q = R + i, w = G + j, e = B + m;
      if (q < 0 || w < 0 || e < 0 || q > 15 || w > 15 || e > 15) continue;
      s += caixas.get((q << 8) | (w << 4) | e) || 0;
    }
    if (s > melhor) { melhor = s; chave = k; }
  }
  const alvo = [((chave >> 8) << 4) + 8, (((chave >> 4) & 15) << 4) + 8, ((chave & 15) << 4) + 8];
  const soma = [0, 0, 0];
  let q = 0;
  for (let i = 0; i < n; i++) {
    if (luz[i] < corte) continue;
    if (Math.abs(px[i * 3] - alvo[0]) > 24 || Math.abs(px[i * 3 + 1] - alvo[1]) > 24 || Math.abs(px[i * 3 + 2] - alvo[2]) > 24) continue;
    for (let c = 0; c < 3; c++) soma[c] += px[i * 3 + c];
    q++;
  }
  return q ? soma.map((v) => v / q) : alvo;
}

/* ------------------------------------------------------------------ */
/* Decisão: zero-shot, aprendizado com exemplos e confiança            */
/* ------------------------------------------------------------------ */

export const AJUSTE = {
  // Vizinhos (exemplos confirmados pelo usuário)
  vizinhos: 15,
  semelhancaMinima: 0.7, // duas tatuagens quaisquer já dão perto de 0,64 neste modelo
  pesoMaximo: 0.75, // o conhecimento de fábrica nunca some
  meiaVida: 3, // quantos vizinhos efetivos para chegar perto do peso máximo
  // Confiança do estilo
  pMinima: 0.55,
  margemMinima: 0.25,
  pTatuagem: 0.5,
  // Quais temas e elementos valem ser sugeridos
  corteTemas: 0.18,
  corteElementos: 0.22, // são 163: melhor sugerir pouco do que errar
};

// Estilos que, por definição, têm cor ou não têm: a cor medida ajuda a separá-los.
const SO_COR = new Set(['realismo', 'aquarela', 'new-school']);
const SEM_COR = new Set(['realismo-preto-cinza', 'blackwork', 'dotwork', 'blackout', 'gravura', 'chicano', 'tribal', 'polinesio', 'fine-line', 'cibersigilismo']);

/** Lê vetores.json (int8 em base64) e devolve vetores normalizados. */
export function lerVetores(json) {
  const grupos = {};
  for (const [nome, g] of Object.entries(json.grupos)) {
    const bin = atob(g.v);
    const lista = g.ids.map((id, i) => {
      const v = new Float32Array(json.dim);
      for (let j = 0; j < json.dim; j++) v[j] = (bin.charCodeAt(i * json.dim + j) << 24) >> 24;
      return { id, v: normalizarVetor(v) };
    });
    grupos[nome] = lista;
  }
  return { escala: json.escala, grupos };
}

export function softmax(x) {
  const m = Math.max(...x);
  const e = x.map((v) => Math.exp(v - m));
  const s = e.reduce((p, q) => p + q, 0);
  return e.map((v) => v / s);
}

/** Probabilidade de cada categoria só pela comparação imagem-texto. */
export function zeroShot(vetor, categorias, escala) {
  if (!categorias || !categorias.length) return [];
  const p = softmax(categorias.map((c) => escala * produto(vetor, c.v)));
  return categorias.map((c, i) => ({ id: c.id, p: p[i] }));
}

/**
 * Vizinhos mais próximos entre os exemplos confirmados.
 * @returns {{vizinhos:[{e,w}], peso:number}} `peso` (0..pesoMaximo) é quanto confiar neles
 */
export function vizinhanca(vetor, exemplos, a = AJUSTE) {
  const perto = [];
  for (const e of exemplos || []) {
    if (!e || !e.vetor || e.vetor.length !== vetor.length) continue;
    const s = produto(vetor, e.vetor);
    if (s > a.semelhancaMinima) perto.push({ e, w: ((s - a.semelhancaMinima) / (1 - a.semelhancaMinima)) ** 2 });
  }
  perto.sort((x, y) => y.w - x.w);
  const vizinhos = perto.slice(0, a.vizinhos);
  let s1 = 0, s2 = 0;
  for (const { w } of vizinhos) { s1 += w; s2 += w * w; }
  if (!s1) return { vizinhos: [], peso: 0 };
  // Número efetivo: um único exemplo, por mais parecido que seja, conta como 1.
  const efetivos = (s1 * s1) / s2;
  const proximidade = Math.min(1, Math.sqrt(vizinhos[0].w) / 0.4);
  return { vizinhos, peso: a.pesoMaximo * (1 - Math.exp(-efetivos / a.meiaVida)) * proximidade };
}

/**
 * Mistura as probabilidades de fábrica com o voto dos vizinhos.
 * @param base [{id,p}] @param rotulos função(exemplo) -> [ids]
 * @param exclusivo true quando as categorias disputam entre si (estilo, cor)
 */
export function misturar(base, { vizinhos, peso }, rotulos, exclusivo = true) {
  const votos = new Map();
  let total = 0;
  for (const { e, w } of vizinhos) {
    const ids = [...new Set((rotulos(e) || []).filter(Boolean))];
    if (!ids.length) continue; // sem marcação nesse grupo: não vota
    total += w;
    for (const id of ids) votos.set(id, (votos.get(id) || 0) + (exclusivo ? w / ids.length : w));
  }
  const saida = new Map(base.map(({ id, p }) => [id, p]));
  if (total) {
    if (exclusivo) {
      for (const [id, p] of saida) saida.set(id, p * (1 - peso));
      for (const [id, v] of votos) saida.set(id, (saida.get(id) || 0) + (peso * v) / total);
    } else {
      // Temas e elementos convivem: o voto dos vizinhos soma, sem apagar o que o modelo viu.
      for (const [id, v] of votos) saida.set(id, 1 - (1 - (saida.get(id) || 0)) * (1 - (0.6 * peso * v) / total));
    }
  }
  return [...saida].map(([id, p]) => ({ id, p })).sort((x, y) => y.p - x.p);
}

/** Reforça ou enfraquece os estilos que dependem de ter cor, conforme a cor medida. */
export function ajustarPelaCor(estilos, pCor) {
  if (pCor == null) return estilos;
  const fator = (id) => (SO_COR.has(id) ? 0.2 + 0.8 * pCor : SEM_COR.has(id) ? 1 - 0.8 * pCor : 0.6);
  const v = estilos.map(({ id, p }) => ({ id, p: p * fator(id) }));
  const soma = v.reduce((t, x) => t + x.p, 0) || 1;
  return v.map(({ id, p }) => ({ id, p: p / soma }));
}

/** Um elemento reconhecido puxa os temas dele: cruz -> religioso. */
export function temasPorElementos(temas, elementos, temasDe) {
  if (!temasDe) return temas;
  const soma = new Map();
  for (const { id, p } of elementos) {
    (temasDe.get(id) || []).forEach((t, i) => soma.set(t, (soma.get(t) || 0) + p * (i ? 0.6 : 1)));
  }
  return temas.map(({ id, p }) => ({ id, p: 0.5 * p + 0.5 * Math.min(1, soma.get(id) || 0) }));
}

/** 'alta' só com probabilidade e folga suficientes; na dúvida, o app pergunta. */
export function avaliarConfianca(estilos, pTatuagem = 1, a = AJUSTE) {
  const [p1 = 0, p2 = 0, p3 = 0] = estilos.map((e) => e.p);
  const candidatos = estilos.slice(0, p3 > 0.04 && p3 > p2 * 0.3 ? 3 : 2).map((e) => e.id);
  const alta = p1 >= a.pMinima && p1 - p2 >= a.margemMinima && pTatuagem >= a.pTatuagem;
  return { confianca: alta ? 'alta' : 'duvida', candidatos };
}

/** Junta tudo: do vetor e da cor medida até a Analise do contrato. */
export function montarAnalise({ vetor, cor }, textos, exemplos, a = AJUSTE) {
  const { escala, grupos } = textos;
  const viz = vizinhanca(vetor, exemplos, a);
  const neutros = zeroShot(vetor, grupos.neutros, escala);
  const pTat = neutros.length ? neutros.find((x) => x.id === 'tatuagem').p : 1;

  const estilos = misturar(ajustarPelaCor(zeroShot(vetor, grupos.estilos, escala), cor.colorida), viz, (e) => e.estilos);
  const elementosBase = zeroShot(vetor, grupos.elementos, escala);
  const temasBase = temasPorElementos(zeroShot(vetor, grupos.temas, escala), elementosBase, textos.temasDe);
  const lista = (base, g, corte) => misturar(base, viz, (e) => e[g], false).filter((x) => x.p >= corte);

  // A medição dos pixels manda; o modelo só desempata.
  const porTexto = zeroShot(vetor, grupos.cores, escala);
  const baseCor = porTexto.map(({ id, p }) => ({ id, p: 0.8 * (cor[id] ?? 1 / 3) + 0.2 * p }));
  const cores = misturar(baseCor, { ...viz, peso: viz.peso * 0.4 }, (e) => [e.cor]);

  return {
    estilos: estilos.slice(0, 5),
    temas: lista(temasBase, 'temas', a.corteTemas).slice(0, 3),
    elementos: lista(elementosBase, 'elementos', a.corteElementos).slice(0, 3),
    cor: cores[0],
    ...avaliarConfianca(estilos, pTat, a),
    pTatuagem: pTat,
    corMedida: cor,
    vetor,
  };
}

/* ------------------------------------------------------------------ */

const LADO_MAXIMO = 1600;

/** Blob -> pixels RGBA. Precisa de navegador; funciona na página e no worker. */
export async function decodificar(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const f = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height));
    const largura = Math.max(1, Math.round(bmp.width * f));
    const altura = Math.max(1, Math.round(bmp.height * f));
    const tela = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(largura, altura)
      : Object.assign(document.createElement('canvas'), { width: largura, height: altura });
    const ctx = tela.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, largura, altura);
    return { pixels: ctx.getImageData(0, 0, largura, altura).data, largura, altura };
  } finally {
    bmp.close();
  }
}
