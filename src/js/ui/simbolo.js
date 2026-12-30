// Símbolo do app: coração atravessado por uma adaga, em traço grosso de flash. Mesmo desenho de src/icones/simbolo.svg.
import { s } from './dom.js';

export function simbolo({ tamanho = 40, tinta = 'var(--osso)', cor = 'var(--acento)', fundo = 'var(--fundo)', contorno = tinta } = {}) {
  return s('svg', { viewBox: '0 0 100 100', width: tamanho, height: tamanho, 'aria-hidden': 'true', class: 'simbolo' },
    s('path', { d: 'M46.5 72h7v13L50 97l-3.5-12z', fill: tinta, stroke: fundo, 'stroke-width': '3', 'stroke-linejoin': 'round' }),
    s('path', { d: 'M50 83C32 71 13 59 13 41c0-10 7.5-17 17-17 8.5 0 15 5 20 13 5-8 11.5-13 20-13 9.5 0 17 7 17 17 0 18-19 30-37 42z', fill: cor, stroke: contorno, 'stroke-width': '5', 'stroke-linejoin': 'round' }),
    s('path', { d: 'M22.5 42c0-5 3-8.5 7.5-8.5', fill: 'none', stroke: tinta, 'stroke-width': '4', 'stroke-linecap': 'round' }),
    s('g', { stroke: fundo, 'stroke-width': 3, 'stroke-linejoin': 'round' },
      s('path', { d: 'M45 24h10v26l-5 5-5-5z', fill: tinta }),
      s('path', { d: 'M50 27v22', fill: 'none', 'stroke-width': '2.5', 'stroke-linecap': 'round' }),
      s('path', { d: 'M45.5 7h9l1 13h-11z', fill: cor }),
      s('path', { d: 'M45 11.5h10M44.7 15.8h10.6', fill: 'none', 'stroke-width': '2.5' }),
      s('path', { d: 'M32 20.5c0-2.5 2-3.5 4-2.5 4 2 24 2 28 0 2-1 4 0 4 2.5s-2 4-4 4H36c-2 0-4-1.5-4-4z', fill: tinta }),
      s('circle', { cx: '50', cy: '5.5', r: '4', fill: tinta })),
  );
}
