// Silhueta do corpo com regiões clicáveis. SVG próprio, sem dependências além do catálogo.
// O desenho é feito só para a metade direita (x >= 0 a partir do eixo) e espelhado, o que garante simetria.
// Cada região tem uma forma visível, recortada pelo contorno do corpo, e um alvo de toque maior e invisível.
import { PARTES, porId } from './catalogo.js';

const NS = 'http://www.w3.org/2000/svg';
const LARGURA = 340; // unidades do viewBox: 1 unidade = 1 px quando a silhueta tem 340 px
const TOPO = -4;
const ALTURA = 792;
const EIXO = LARGURA / 2;

// ------------------------------------------------------------ Curvas
const n = (v) => Math.round(v * 10) / 10;

/** Curva suave (Catmull-Rom) que passa pelos pontos. Um ponto com terceiro valor 1 vira canto vivo. */
export function curva(pontos, fechada = false) {
  const total = pontos.length;
  const em = (i) => (fechada ? pontos[(i + total) % total] : pontos[Math.min(Math.max(i, 0), total - 1)]);
  const T = 1 / 6;
  let d = `M${n(pontos[0][0])} ${n(pontos[0][1])}`;
  for (let i = 0; i < (fechada ? total : total - 1); i += 1) {
    const [p0, p1, p2, p3] = [em(i - 1), em(i), em(i + 1), em(i + 2)];
    const s1 = p1[2] ? 0 : T;
    const s2 = p2[2] ? 0 : T;
    d += `C${n(p1[0] + (p2[0] - p0[0]) * s1)} ${n(p1[1] + (p2[1] - p0[1]) * s1)} ${n(p2[0] - (p3[0] - p1[0]) * s2)} ${n(p2[1] - (p3[1] - p1[1]) * s2)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return fechada ? `${d}Z` : d;
}

const poli = (...pontos) => `M${pontos.map((p) => p.join(' ')).join('L')}Z`;
const caixa = (x1, y1, x2, y2) => poli([x1, y1], [x2, y1], [x2, y2], [x1, y2]);

/** Dedo: cápsula de (x1,y1) a (x2,y2), mais fina na ponta. */
function dedo(x1, y1, x2, y2, r1, r2) {
  const c = Math.hypot(x2 - x1, y2 - y1);
  const [dx, dy] = [(x2 - x1) / c, (y2 - y1) / c];
  const [nx, ny] = [dy, -dx];
  return curva([
    [x1 + nx * r1, y1 + ny * r1], [(x1 + x2) / 2 + nx * r1, (y1 + y2) / 2 + ny * r1],
    [x2 + nx * r2 - dx * r2 * 0.6, y2 + ny * r2 - dy * r2 * 0.6], [x2 + dx * r2 * 0.4, y2 + dy * r2 * 0.4],
    [x2 - nx * r2 - dx * r2 * 0.6, y2 - ny * r2 - dy * r2 * 0.6], [(x1 + x2) / 2 - nx * r1, (y1 + y2) / 2 - ny * r1],
    [x1 - nx * r1, y1 - ny * r1], [x1 - dx * r1, y1 - dy * r1],
  ], true);
}

// ------------------------------------------------------------ Contornos do corpo (metade direita)
const CABECA = curva([[0, 10, 1], [12, 11.4], [24, 18], [31.5, 30], [34.5, 44], [34, 58], [31, 74], [23, 92], [11, 104], [0, 107, 1]], true);
const ORELHA = curva([[31, 53], [36, 49], [40, 52], [39, 61], [36, 70], [32, 73], [29, 66]], true);
const PESCOCO = curva([[0, 80, 1], [23, 80, 1], [21.5, 100], [23, 113], [31, 121], [42, 126.3], [54, 134, 1], [60, 160, 1], [0, 160, 1]], true);

const LATERAL_TRONCO = [[60, 176], [64, 196], [63, 222], [58, 254], [53, 284], [53, 306], [58, 332], [65, 358], [70, 386]];
const TRONCO = curva([[0, 118, 1], [30, 122, 1], [44, 128.5], [56, 134, 1], [72, 150, 1], ...LATERAL_TRONCO, [71, 412], [66, 424, 1], [0, 404, 1]], true);
const PERNA = curva([
  [60, 366, 1], [69, 384], [71.5, 410], [71, 445], [67.5, 485], [62, 520], [57.5, 545], [56.5, 565], [57, 585], [60, 612], [59, 640], [52.5, 672], [45.5, 700], [44, 716],
  [40, 724, 1], [23, 724, 1],
  [23.5, 714], [22.5, 696], [17, 668], [12.5, 640], [13, 612], [17, 588], [18, 566], [15.5, 545], [11, 515], [6, 475], [3, 440], [1.2, 418], [0, 404, 1], [0, 366, 1],
], true);

const BRACO = curva([
  [34, 123, 1], [46, 127.6], [62, 131.4], [77, 135.5], [90, 143.5], [98.5, 156], [102.5, 174], [105, 196], [109.5, 222], [113, 246], [116, 268], [121.5, 288], [127.5, 308], [131, 330], [133.5, 356], [136.5, 380], [138.5, 396],
  [139, 408, 1], [120, 410, 1],
  [118.5, 396], [113, 372], [103.5, 344], [94.5, 316], [89, 292], [86, 272], [81.5, 250], [75.5, 226], [69, 204], [64, 188, 1], [56, 170, 1],
], true);

const PALMA = curva([[121, 388, 1], [136, 387, 1], [140, 401], [148, 415], [153, 430], [153, 440], [148, 446], [130, 449], [123, 445], [119, 430], [117.5, 412]], true);
const DEDOS_MAO = [
  curva([[137, 396, 1], [145, 402], [153, 409], [160, 421], [165.5, 433], [165.8, 440], [161, 442], [156, 436], [151, 428], [146, 426, 1]], true), // polegar
  dedo(149, 440, 156, 471, 4.4, 3.6),
  dedo(142, 442, 148, 479, 4.5, 3.7),
  dedo(134.5, 443, 138.5, 476, 4.4, 3.6),
  dedo(127, 441, 128.5, 466, 4.1, 3.3),
];

const PE_FRENTE = curva([[24, 706, 1], [44, 706, 1], [47, 718], [53, 731], [59, 744], [61, 754], [55, 760], [40, 763], [26, 762], [20, 757], [20, 744], [22, 728]], true);
const DEDOS_PE = [
  dedo(27, 750, 26, 764, 6.8, 6),
  dedo(36.5, 752, 36.5, 766, 4.2, 3.8),
  dedo(43.5, 751, 44.5, 763.5, 4, 3.6),
  dedo(50, 749, 51.5, 760, 3.8, 3.4),
  dedo(56, 746, 58, 755, 3.5, 3.1),
];
const PE_COSTAS = curva([[23, 704, 1], [44.5, 704, 1], [45, 722], [47.5, 740], [47, 755], [40, 762], [29, 763], [21, 757], [19.5, 744], [22, 726]], true);
const PONTA_PE = curva([[40, 724], [50, 734], [58, 745], [62, 754], [56, 758.5], [44, 757], [36, 744]], true); // aparece por trás do calcanhar

const CORPO = {
  cabeca: [CABECA], orelha: [ORELHA], pescoco: [PESCOCO], tronco: [PESCOCO, TRONCO, PERNA], perna: [PERNA],
  braco: [BRACO], mao: [PALMA, BRACO], dedos: DEDOS_MAO, ombro: [BRACO, TRONCO],
};
const VISTAS = {
  frente: { ...CORPO, pe: [PE_FRENTE, PERNA], dedosPe: DEDOS_PE },
  costas: { ...CORPO, pe: [PE_COSTAS, PONTA_PE, PERNA] },
};
const ORDEM_PINTURA = {
  frente: [ORELHA, PESCOCO, PERNA, TRONCO, BRACO, CABECA, PALMA, ...DEDOS_MAO, PE_FRENTE, ...DEDOS_PE],
  costas: [PESCOCO, PERNA, TRONCO, BRACO, ORELHA, CABECA, PALMA, ...DEDOS_MAO, PONTA_PE, PE_COSTAS],
};

// ------------------------------------------------------------ Regiões
// id: parte do catálogo; em: contorno que recorta a forma; forma: área visível; alvo: área de toque;
// n: onde mostrar a quantidade; rotulo: marcador externo { linhas, x, y (centro, vista inteira), ate: [x, y] }.
// A ordem importa: as de baixo ficam por cima e ganham o toque.
const BRACO_COMUM = [
  { id: 'ombro', em: 'ombro', forma: curva([[74, 130, 1], [88, 134, 1], [110, 150, 1], [116, 188, 1], [104, 193], [88, 186], [76, 170], [72, 150]], true), alvo: caixa(76, 130, 126, 190), n: [90, 166] },
];
const MAO_COMUM = [
  { id: 'pulso', em: 'mao', forma: curva([[104, 385, 1], [120, 387], [146, 381, 1], [150, 400, 1], [130, 405], [110, 404, 1]], true), alvo: caixa(106, 369, 168, 406), n: [129, 399] },
];
const DEDOS = { id: 'dedos', em: 'dedos', forma: `${poli([112, 446], [131, 448], [150, 443], [170, 443], [170, 490], [112, 490])}${poli([148.5, 403], [170, 396], [170, 444], [150, 443], [153, 430])}`, alvo: `${caixa(112, 446, 170, 492)}${poli([155, 408], [170, 404], [170, 446], [155, 446])}`, n: [144, 469] };
const PERNA_COMUM = [
  { id: 'coxa-lateral', em: 'perna', forma: curva([[60, 398, 1], [80, 396, 1], [80, 536, 1], [57, 538, 1], [55, 500], [58, 450]], true), alvo: caixa(58, 400, 100, 540), n: [64, 462] },
  { id: 'perna-lateral', em: 'perna', forma: curva([[52, 592, 1], [70, 592, 1], [70, 680, 1], [44.5, 680, 1], [45, 664], [49, 630]], true), alvo: caixa(48, 590, 98, 680), n: [53.5, 634] },
];

export const REGIOES = {
  frente: [
    { id: 'rosto', em: 'cabeca', forma: caixa(-1, 36, 50, 115), alvo: caixa(0, 38, 36, 97), n: [0, 56] },
    { id: 'cabeca', em: 'cabeca', forma: curva([[-1, 0, 1], [50, 0, 1], [50, 44, 1], [32, 46], [26, 36], [14, 31], [0, 30, 1], [-1, 30, 1]], true), alvo: caixa(0, -4, 42, 34), n: [0, 25] },
    { id: 'pescoco-lateral', em: 'pescoco', forma: curva([[13, 94, 1], [40, 80, 1], [44, 127, 1], [28, 124], [14, 122, 1], [12, 110]], true), alvo: poli([18, 92], [40, 88], [44, 122], [18, 122]), rotulo: { linhas: ['Pescoço', '(lateral)'], x: 42, y: 72, ate: [-19, 109] } },
    { id: 'pescoco-frente', em: 'pescoco', forma: curva([[-1, 90, 1], [15, 92, 1], [12, 110], [13, 122, 1], [6, 127], [-1, 129, 1]], true), alvo: caixa(0, 90, 19, 128), n: [0, 119] },
    { id: 'peito', em: 'tronco', forma: curva([[9, 150, 1], [30, 150], [54, 147], [74, 145, 1], [68, 176], [65, 192], [58, 207], [38, 214], [18, 210], [9, 203, 1]], true), alvo: caixa(18, 158, 62, 216), n: [36, 186] },
    { id: 'clavicula', em: 'tronco', forma: curva([[-1, 129, 1], [10, 128], [20, 127, 1], [25, 121, 1], [48, 126], [74, 133, 1], [74, 145, 1], [54, 147], [30, 150], [9, 149], [-1, 150, 1]], true), alvo: caixa(0, 128, 74, 165), n: [38, 142] },
    { id: 'costelas', em: 'tronco', forma: curva([[34, 215, 1], [58, 207], [74, 188, 1], [74, 310, 1], [46, 308, 1], [40, 286], [36, 250]], true), alvo: caixa(37, 216, 74, 312), n: [50, 256] },
    { id: 'abdomen', em: 'tronco', forma: curva([[-1, 238, 1], [10, 232], [34, 217, 1], [36, 250], [40, 286], [44, 308], [42, 330], [30, 349], [12, 357], [-1, 358, 1]], true), alvo: caixa(0, 238, 37, 344), n: [0, 318] },
    { id: 'esterno', em: 'tronco', forma: curva([[-1, 151, 1], [8, 150, 1], [8.5, 190], [11, 205], [20, 213, 1], [10, 228], [-1, 237, 1]], true), alvo: caixa(0, 160, 18.5, 237), n: [0, 192] },
    { id: 'coxa-frente', em: 'perna', forma: curva([[74, 390, 1], [54, 402], [34, 412], [12, 412, 1], [17, 460], [21, 510], [20, 538, 1], [56, 538, 1], [55, 500], [58, 450], [60, 398, 1]], true), alvo: caixa(20, 410, 58, 540), n: [38, 470] },
    { id: 'quadril', em: 'tronco', forma: curva([[44, 310, 1], [74, 310, 1], [80, 392, 1], [54, 402], [38, 409, 1], [40, 384], [38, 362], [32, 350, 1], [42, 330]], true), alvo: caixa(38, 314, 92, 398), n: [54, 366] },
    { id: 'virilha', em: 'tronco', forma: curva([[-1, 359, 1], [12, 358], [30, 351, 1], [36, 364], [38, 384], [36, 409, 1], [12, 411, 1], [0, 400, 1], [-1, 400, 1]], true), alvo: caixa(0, 350, 37, 406), n: [0, 384] },
    { id: 'coxa-interna', em: 'perna', forma: curva([[-1, 400, 1], [11, 413, 1], [16, 460], [20, 510], [19, 538, 1], [-1, 538, 1]], true), alvo: caixa(0, 407, 19.5, 540), n: [10, 446] },
    { id: 'joelho', em: 'perna', forma: caixa(0, 540, 80, 590), alvo: caixa(9, 541, 78, 589), n: [37.5, 566] },
    { id: 'canela', em: 'perna', forma: curva([[0, 592, 1], [51, 592, 1], [48, 630], [44, 664], [43.5, 680, 1], [0, 680, 1]], true), alvo: caixa(7, 590, 47, 680), n: [32, 634] },
    PERNA_COMUM[0], PERNA_COMUM[1],
    { id: 'pe', em: 'pe', forma: curva([[0, 711, 1], [34, 712.5], [70, 710, 1], [70, 743, 1], [48, 747.5], [28, 747.5], [0, 748, 1]], true), alvo: caixa(10, 710, 84, 748), n: [37, 734] },
    { id: 'tornozelo', em: 'pe', forma: curva([[0, 682, 1], [70, 682, 1], [70, 708, 1], [34, 710.5], [0, 709, 1]], true), alvo: caixa(8, 673, 90, 710), n: [33.5, 699] },
    { id: 'dedos-do-pe', em: 'dedosPe', forma: curva([[0, 750, 1], [28, 749], [48, 749], [70, 748, 1], [70, 780, 1], [0, 780, 1]], true), alvo: caixa(10, 748, 84, 787), n: [38, 762] },

    { id: 'biceps', em: 'braco', forma: curva([[86, 187, 1], [104, 195], [120, 190, 1], [126, 262, 1], [104, 262], [94, 260, 1], [90, 236], [84, 210]], true), alvo: poli([84, 190], [128, 190], [134, 256], [90, 256]), n: [100, 228] },
    BRACO_COMUM[0],
    { id: 'braco-interno', em: 'braco', forma: curva([[62, 180, 1], [84, 187, 1], [83, 210], [89, 236], [93, 260, 1], [78, 262, 1]], true), alvo: poli([74, 206], [84, 206], [92, 256], [80, 256]), rotulo: { linhas: ['Braço', '(interno)'], x: 37, y: 117, ate: [-80, 226] } },
    { id: 'axila', em: 'ombro', forma: curva([[63, 176], [70, 170], [76, 176], [78, 188], [74, 198], [67, 200], [62, 190]], true), alvo: caixa(63, 174, 77, 200), rotulo: { linhas: ['Axila'], x: 306, y: 122, ate: [70, 184] } },
    { id: 'dobra-do-braco', em: 'braco', forma: curva([[76, 264, 1], [94, 262], [126, 264, 1], [134, 290, 1], [108, 292], [80, 294, 1]], true), alvo: caixa(82, 257, 138, 295), n: [103.5, 281] },
    { id: 'antebraco-interno', em: 'braco', forma: curva([[80, 296, 1], [108, 294], [140, 292, 1], [150, 380, 1], [120, 385], [100, 384, 1]], true), alvo: poli([86, 296], [140, 296], [152, 368], [98, 368]), n: [115, 340] },
    MAO_COMUM[0],
    { id: 'palma', em: 'mao', forma: curva([[108, 406, 1], [130, 407], [150, 401, 1], [156, 430], [152, 442], [131, 447], [110, 446, 1]], true), alvo: caixa(108, 407, 154, 446), n: [134, 430] },
    DEDOS,
    { id: 'orelha', em: 'orelha', forma: caixa(33.4, 44, 46, 78), alvo: caixa(34, 46, 46, 78), rotulo: { linhas: ['Orelha'], x: 42, y: 26, ate: [-37, 58] } },
    { id: 'labio', em: 'cabeca', forma: curva([[-1, 83, 1], [4, 82.4], [10, 86, 1], [5, 90], [-1, 91, 1]], true), alvo: caixa(0, 80, 12, 90), rotulo: { linhas: ['Lábio', '(interno)'], x: 292, y: 62, ate: [7, 86] } },
  ],
  costas: [
    { id: 'cabeca', em: 'cabeca', forma: caixa(-1, 0, 50, 89), alvo: caixa(0, -4, 38, 84), n: [0, 48] },
    { id: 'nuca', em: 'pescoco', forma: curva([[-1, 80, 1], [30, 80, 1], [34, 126, 1], [18, 122], [-1, 126, 1]], true), alvo: caixa(0, 85, 38, 123), n: [0, 112] },
    { id: 'escapula', em: 'tronco', forma: curva([[9, 167, 1], [34, 161], [54, 154], [69, 151, 1], [73, 190], [70, 214, 1], [48, 224], [26, 220], [9, 214, 1]], true), alvo: caixa(18, 162, 62, 222), n: [38, 194] },
    { id: 'costas-alto', em: 'tronco', forma: curva([[-1, 127, 1], [18, 123], [34, 121, 1], [54, 128], [72, 132, 1], [69, 149, 1], [54, 152.5], [34, 159.5], [9, 165.5], [-1, 166, 1]], true), alvo: caixa(0, 124, 76, 162), n: [34, 146] },
    { id: 'costas-meio', em: 'tronco', forma: curva([[9, 216, 1], [26, 222], [48, 226], [74, 214, 1], [74, 292, 1], [40, 294], [9, 298, 1]], true), alvo: caixa(18, 223, 66, 294), n: [34, 260] },
    { id: 'lombar', em: 'tronco', forma: curva([[-1, 300, 1], [9, 300], [40, 296], [74, 294, 1], [84, 346, 1], [60, 340], [36, 344], [14, 352], [-1, 362, 1]], true), alvo: caixa(0, 296, 72, 344), n: [32, 322] },
    { id: 'coluna', em: 'tronco', forma: caixa(-1, 167, 7.5, 298), alvo: caixa(0, 164, 18.5, 297), n: [0, 232] },
    { id: 'coxa-posterior', em: 'perna', forma: curva([[-1, 414, 1], [14, 422], [38, 423], [58, 414, 1], [57, 460], [55, 500], [56, 538, 1], [-1, 538, 1]], true), alvo: caixa(3, 418, 58, 540), n: [35, 480] },
    { id: 'gluteos', em: 'tronco', forma: curva([[-1, 364, 1], [14, 354], [36, 346], [60, 342], [84, 348, 1], [84, 394, 1], [60, 412], [38, 421], [14, 420], [-1, 411, 1]], true), alvo: caixa(0, 346, 78, 414), n: [36, 386] },
    { id: 'atras-do-joelho', em: 'perna', forma: caixa(0, 540, 80, 590), alvo: caixa(9, 541, 78, 589), n: [37.5, 566] },
    { id: 'panturrilha', em: 'perna', forma: curva([[0, 592, 1], [51, 592, 1], [48, 630], [44, 664], [43.5, 680, 1], [0, 680, 1]], true), alvo: caixa(7, 590, 47, 680), n: [32, 634] },
    PERNA_COMUM[0], PERNA_COMUM[1],
    { id: 'calcanhar', em: 'pe', forma: curva([[0, 711, 1], [34, 712.5], [70, 710, 1], [70, 775, 1], [40, 756], [0, 756, 1]], true), alvo: caixa(10, 714, 84, 756), n: [33.5, 742] },
    { id: 'tornozelo', em: 'pe', forma: curva([[0, 682, 1], [70, 682, 1], [70, 708, 1], [34, 710.5], [0, 709, 1]], true), alvo: caixa(8, 674, 90, 712), n: [33.5, 699] },
    { id: 'sola-do-pe', em: 'pe', forma: curva([[0, 757, 1], [40, 757], [70, 772, 1], [70, 780, 1], [0, 780, 1]], true), alvo: caixa(14, 757, 64, 774), rotulo: { linhas: ['Sola', 'do pé'], x: 292, y: 716, ate: [33, 761] } },

    { id: 'triceps', em: 'braco', forma: curva([[62, 172, 1], [80, 176], [96, 191, 1], [99, 220], [104, 262, 1], [78, 262, 1]], true), alvo: poli([59, 192], [99, 192], [105, 256], [66, 256]), n: [85, 222] },
    { id: 'braco-externo', em: 'braco', forma: curva([[98, 192, 1], [120, 188, 1], [126, 262, 1], [106, 262, 1], [101, 220]], true), alvo: poli([99, 192], [138, 190], [144, 256], [105, 256]), n: [107, 226] },
    { ...BRACO_COMUM[0], forma: curva([[70, 130, 1], [88, 134, 1], [110, 150, 1], [116, 186, 1], [100, 191], [82, 176], [72, 150]], true) },
    { id: 'cotovelo', em: 'braco', forma: curva([[76, 264, 1], [94, 262], [126, 264, 1], [134, 290, 1], [108, 292], [80, 294, 1]], true), alvo: caixa(82, 257, 138, 295), n: [103.5, 281] },
    { id: 'antebraco-externo', em: 'braco', forma: curva([[80, 296, 1], [108, 294], [140, 292, 1], [150, 380, 1], [120, 385], [100, 384, 1]], true), alvo: poli([86, 296], [140, 296], [152, 368], [98, 368]), n: [115, 340] },
    MAO_COMUM[0],
    { id: 'mao', em: 'mao', forma: curva([[108, 406, 1], [130, 407], [150, 401, 1], [156, 430], [152, 442], [131, 447], [110, 446, 1]], true), alvo: caixa(108, 407, 154, 446), n: [134, 430] },
    DEDOS,
    { id: 'atras-da-orelha', em: 'orelha', forma: caixa(33.4, 44, 46, 78), alvo: caixa(34, 44, 46, 78), rotulo: { linhas: ['Atrás', 'da orelha'], x: 42, y: 34, ate: [-36, 60] } },
  ],
};

// ------------------------------------------------------------ Traços de anatomia (só decoração)
const TRACOS = {
  frente: [
    // rosto neutro
    [[8.5, 52.5], [14, 50], [22, 52.5]], [[9.5, 59], [15, 61.5], [20.5, 59]], [[3.5, 56], [3.6, 66], [6, 72.5], [2, 75]], [[0, 85.6], [5, 85], [10, 85.6]], [[0, 91.5], [5, 90.6]],
    // pescoço e clavículas
    [[19, 100], [13, 112], [5, 126]], [[6, 131], [18, 133], [36, 131], [56, 134], [70, 138]],
    // peito, costelas e abdômen
    [[64, 180], [58, 198], [44, 208], [26, 208], [10, 201]], [[0, 158], [0, 226]],
    [[5, 224], [16, 234], [28, 250], [36, 270]], [[62, 214], [52, 222], [46, 232]], [[60, 230], [50, 238], [45, 247]], [[57, 246], [49, 253], [45, 261]],
    [[24, 268], [27, 290], [26, 312]], [[0, 244], [0, 302]], [[-2.5, 309], [0, 312.5], [2.5, 309]],
    [[52, 326], [44, 346], [30, 366], [14, 384], [4, 398]],
    // braço
    [[74, 142], [80, 160], [92, 178], [100, 188]], [[86, 200], [96, 226], [99, 248]], [[92, 273], [102, 276], [113, 271]], [[110, 300], [118, 330], [124, 362]], [[121, 394], [130, 395.5], [138, 392]],
    [[134, 404], [141, 413], [144, 428]], [[123, 429], [133, 425], [147, 432]],
    // perna
    [[52, 408], [46, 450], [47, 500], [45, 528]], [[24, 498], [23, 518], [27, 534]],
    [[24, 548], [22, 562], [27, 577], [37, 582], [47, 577], [52, 562], [50, 548]], [[36, 594], [35, 630], [35, 670], [36, 690]],
    
    [[29, 722], [28, 738]], [[36.5, 722], [39, 739]], [[42, 721], [49, 738]],
  ],
  costas: [
    [[0, 88], [0, 118]], [[22, 82], [12, 88], [0, 90]],
    [[23, 118], [34, 130], [50, 138], [66, 142]], [[62, 146], [40, 154], [24, 176], [10, 224], [0, 262]],
    [[30, 162], [24, 184], [28, 206], [40, 214]], [[40, 214], [52, 200], [62, 184]], [[0, 128], [0, 342]],
    [[62, 206], [54, 232], [38, 262], [22, 292]], [[10, 262], [12, 290], [9, 318]], [[14, 340], [17, 343], [15, 347]],
    [[0, 352], [0, 408]], [[0, 408], [14, 416], [34, 418], [52, 410]], [[56, 350], [62, 368], [60, 388]],
    [[72, 146], [80, 164], [92, 182], [100, 188]], [[88, 198], [96, 224], [95, 248]], [[80, 200], [86, 226], [92, 244]],
    [[95, 272], [101, 279], [109, 272]], [[104, 286], [112, 318], [124, 366]], 
    [[132, 414], [131, 436]], [[137, 414], [140, 436]], [[126, 416], [125, 434]],
    [[34, 428], [36, 470], [37, 510], [30, 540]], [[37, 510], [46, 530], [50, 546]], [[22, 566], [36, 570], [52, 565]],
    [[37, 594], [36, 622], [36, 648]], [[17, 640], [24, 654], [36, 648], [48, 658], [55, 646]], [[30, 668], [31, 696], [28, 716]], [[41, 668], [39, 696], [42, 716]],
    [[24, 752], [33, 756], [43, 751]],
  ],
};

// Separação entre os dedos: só o necessário para lê-los como dedos.
const ENTRE_DEDOS = [[[145.4, 444], [151.6, 467]], [[138.4, 445], [143, 473]], [[130.8, 444], [133.4, 464]]];
const ENTRE_DEDOS_PE = [[[33, 752], [32.6, 764]], [[40, 751], [40.6, 764]], [[46.6, 750], [48, 761]], [[52.8, 747], [55, 756]]];

// ------------------------------------------------------------ DOM
const ESTILO = `
.silhueta{position:relative;width:100%;max-width:420px;margin-inline:auto;
  --_pele:var(--sil-pele,#2a302c);--_linha:var(--sil-linha,#8f9a90);--_ativa:var(--sil-ativa,#d8452e);--_foco:var(--sil-foco,#f3ecdc);--_texto:var(--sil-texto,#e9e2d0);--_fundo:var(--sil-fundo,#111613)}
.silhueta svg{display:block;width:100%;height:auto;overflow:visible;touch-action:manipulation;-webkit-user-select:none;user-select:none}
.sil-contorno{fill:none;stroke:var(--_linha);stroke-width:3;stroke-linejoin:round}
.sil-pele{fill:var(--_pele);stroke:var(--_pele);stroke-width:.6}
.sil-traco{fill:none;stroke:var(--_linha);stroke-width:1;stroke-linecap:round;opacity:.42;pointer-events:none}
.sil-dedo{fill:none;stroke:var(--_linha);stroke-width:.9;opacity:.7;pointer-events:none}
.sil-regiao{cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent}
.sil-forma{fill:var(--_ativa);fill-opacity:0;stroke:var(--_fundo);stroke-opacity:.62;stroke-width:1.1;transition:fill-opacity .15s}
.sil-alvo{fill:transparent;stroke:none;pointer-events:all}
.sil-regiao.tem .sil-forma{fill:var(--_foco);fill-opacity:.13}
.sil-regiao.ativa .sil-forma{fill:var(--_ativa);fill-opacity:.92;stroke-opacity:0}
.sil-regiao:focus-visible .sil-forma{stroke:var(--_foco);stroke-opacity:1;stroke-width:3.5}
.sil-guia{fill:none;stroke:var(--_linha);stroke-width:1;pointer-events:none}
.sil-ponto{fill:var(--_linha);stroke:var(--_fundo);stroke-width:1;pointer-events:none}
.sil-caixa{fill:transparent;stroke:var(--_linha);stroke-width:1;stroke-opacity:.7}
.sil-regiao text{pointer-events:none;text-anchor:middle;fill:var(--_texto);font-size:11.5px;font-weight:500}
.sil-regiao .sil-n{font-weight:700;font-size:11.5px;paint-order:stroke;stroke:var(--_fundo);stroke-width:3px;stroke-linejoin:round}
.sil-regiao.ativa .sil-ponto,.sil-regiao.ativa .sil-caixa{fill:var(--_ativa);stroke:var(--_ativa);stroke-opacity:1}
.sil-regiao.ativa .sil-guia{stroke:var(--_ativa)}
.sil-regiao.ativa text{fill:#fff}
.sil-regiao.ativa .sil-n{stroke:rgba(0,0,0,.55)}
.sil-regiao:focus-visible .sil-caixa{stroke:var(--_foco);stroke-opacity:1;stroke-width:2.5}
.sil-legenda{min-height:1.5em;margin:.35rem 0 0;text-align:center;font-size:.95rem;line-height:1.5;color:var(--_texto)}
@media (hover:hover){.sil-regiao:not(.ativa):hover .sil-forma{fill:var(--_ativa);fill-opacity:.32}.sil-regiao:not(.ativa):hover .sil-caixa{fill:var(--_ativa);fill-opacity:.32}}
@media (prefers-reduced-motion:reduce){.sil-forma{transition:none}}
@media (forced-colors:active){.sil-regiao.ativa .sil-forma,.sil-regiao.ativa .sil-caixa{fill:Highlight}.sil-regiao:focus-visible .sil-forma{stroke:Highlight}}
`;

let serie = 0;

let comEstilo = false;
function garantirEstilo() {
  if (comEstilo) return;
  comEstilo = true;
  // Folha construída em JS: vale mesmo com CSP que proíba <style> criado em execução.
  if (document.adoptedStyleSheets && 'replaceSync' in CSSStyleSheet.prototype) {
    const folha = new CSSStyleSheet();
    folha.replaceSync(ESTILO);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, folha];
    return;
  }
  const estilo = document.createElement('style');
  estilo.textContent = ESTILO;
  document.head.append(estilo);
}

function el(nome, atributos = {}, ...filhos) {
  const no = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(atributos)) no.setAttribute(k, v);
  no.append(...filhos);
  return no;
}

/** Repete o conteúdo nos dois lados do corpo. */
function nosDoisLados(criar) {
  return [
    el('g', { transform: `translate(${EIXO} 0)` }, ...criar()),
    el('g', { transform: `translate(${EIXO} 0) scale(-1 1)` }, ...criar()),
  ];
}

const plural = (q) => (q === 0 ? 'nenhuma ideia' : q === 1 ? '1 ideia' : `${q} ideias`);

/**
 * Cria a silhueta. Devolve um HTMLElement com o método .atualizar({ selecionadas, contagens }).
 * aoAlternar(idParte) é chamado a cada toque; quem usa decide a seleção e chama .atualizar().
 */
export function criarSilhueta({ vista = 'frente', selecionadas = new Set(), contagens = {}, aoAlternar = () => {} } = {}) {
  garantirEstilo();
  serie += 1;
  const contornos = VISTAS[vista];
  let ativas = new Set(selecionadas);
  let quantas = contagens ?? {};
  let emFoco = null;

  const raiz = document.createElement('div');
  raiz.className = 'silhueta';
  raiz.dataset.vista = vista;

  const svg = el('svg', {
    viewBox: `0 ${TOPO} ${LARGURA} ${ALTURA}`, role: 'group',
    'aria-label': vista === 'frente' ? 'Corpo visto de frente. Escolha uma ou mais partes.' : 'Corpo visto de costas. Escolha uma ou mais partes.',
  });
  const recorte = (nome) => `silhueta-${serie}-${nome}`;

  svg.append(el('defs', {}, ...Object.entries(contornos).map(([nome, caminhos]) => el('clipPath', { id: recorte(nome) }, ...caminhos.map((d) => el('path', { d }))))));
  svg.append(el('g', { 'aria-hidden': 'true' },
    ...nosDoisLados(() => ORDEM_PINTURA[vista].map((d) => el('path', { d, class: 'sil-contorno' }))),
    ...nosDoisLados(() => ORDEM_PINTURA[vista].map((d) => el('path', { d, class: 'sil-pele' })))));

  const nos = new Map();
  for (const regiao of REGIOES[vista]) {
    const g = el('g', { class: 'sil-regiao', role: 'button', tabindex: '0', 'data-parte': regiao.id });
    g.append(...nosDoisLados(() => [
      el('path', { d: regiao.alvo, class: 'sil-alvo' }),
      el('path', { d: regiao.forma, class: 'sil-forma', 'clip-path': `url(#${recorte(regiao.em)})` }),
    ]));
    nos.set(regiao.id, { g, regiao, nome: porId(PARTES, regiao.id)?.nome ?? regiao.id });
    svg.append(g);
  }

  // Traços por cima das regiões, sem capturar toque.
  svg.append(el('g', { 'aria-hidden': 'true' }, ...nosDoisLados(() => [
    ...[...ENTRE_DEDOS, ...(contornos.dedosPe ? ENTRE_DEDOS_PE : [])].map((p) => el('path', { d: curva(p), class: 'sil-dedo' })),
    ...TRACOS[vista].map((p) => el('path', { d: curva(p), class: 'sil-traco' })),
  ])));

  // Números e marcadores externos ficam no topo e fazem parte do botão da região.
  for (const item of nos.values()) {
    const { g, regiao } = item;
    const topo = el('g', { class: g.getAttribute('class'), 'data-parte': regiao.id, 'aria-hidden': 'true' });
    if (regiao.rotulo) {
      const { linhas, x, y, ate } = regiao.rotulo;
      const larg = Math.max(...linhas.map((l) => l.length)) * 6.7 + 10;
      const alt = 40;
      const [px, py] = [EIXO + ate[0], ate[1]];
      const saidaX = Math.abs(px - x) > larg / 2 + 6 ? x + Math.sign(px - x) * (larg / 2) : px;
      const saidaY = saidaX === px ? y + Math.sign(py - y) * (alt / 2) : y;
      topo.append(
        el('path', { d: `M${n(saidaX)} ${n(saidaY)}L${n(px)} ${n(py)}`, class: 'sil-guia' }),
        el('circle', { cx: px, cy: py, r: 2.6, class: 'sil-ponto' }),
        el('rect', { x: n(x - larg / 2), y: y - alt / 2, width: n(larg), height: alt, rx: 7, class: 'sil-caixa' }),
      );
      item.linhas = linhas.map((linha, i) => el('text', { x, y: y + 4.2 + (i - (linhas.length - 1) / 2) * 14 }, linha));
      topo.append(...item.linhas);
      item.numero = el('text', { class: 'sil-n', x: n(x + larg / 2 - 2), y: n(y - alt / 2 + 4) });
    } else {
      item.numero = el('text', { class: 'sil-n', x: EIXO + regiao.n[0], y: regiao.n[1] + 4 });
      topo.style.pointerEvents = 'none';
    }
    topo.append(item.numero);
    item.topo = topo;
    svg.append(topo);
  }

  const legenda = document.createElement('p');
  legenda.className = 'sil-legenda';
  legenda.setAttribute('aria-hidden', 'true');

  function mostrar(id) {
    const item = id && nos.get(id);
    if (item) {
      const q = quantas[id] ?? 0;
      legenda.textContent = q ? `${item.nome}: ${plural(q)}` : item.nome;
    } else {
      legenda.textContent = 'Toque em uma parte do corpo';
    }
  }

  function pintar() {
    for (const [id, item] of nos) {
      const q = quantas[id] ?? 0;
      const ativa = ativas.has(id);
      for (const g of [item.g, item.topo]) {
        g.classList.toggle('ativa', ativa);
        g.classList.toggle('tem', q > 0);
      }
      item.g.setAttribute('aria-pressed', String(ativa));
      item.g.setAttribute('aria-label', `${item.nome}, ${plural(q)}`);
      item.numero.textContent = q > 0 ? String(q) : '';
    }
    mostrar(emFoco);
  }

  const parteDe = (evento) => evento.target.closest?.('[data-parte]')?.dataset.parte ?? null;
  svg.addEventListener('click', (evento) => {
    const id = parteDe(evento);
    if (!id) return;
    emFoco = id;
    mostrar(id);
    aoAlternar(id);
  });
  svg.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    const id = parteDe(evento);
    if (!id) return;
    evento.preventDefault();
    if (!evento.repeat) aoAlternar(id);
  });
  svg.addEventListener('focusin', (evento) => { emFoco = parteDe(evento); mostrar(emFoco); });
  svg.addEventListener('pointerover', (evento) => { if (evento.pointerType === 'mouse') mostrar(parteDe(evento) ?? emFoco); });
  svg.addEventListener('pointerleave', () => mostrar(emFoco));

  raiz.append(svg, legenda);
  raiz.atualizar = ({ selecionadas: novas, contagens: numeros } = {}) => {
    if (novas) ativas = new Set(novas);
    if (numeros) quantas = numeros;
    pintar();
  };
  pintar();
  return raiz;
}
