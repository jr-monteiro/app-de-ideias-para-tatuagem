// Regras do que a análise pode preencher e do que só o usuário confirma. Puro, testável em Node.

const MAX_TEMAS = 2;
const MAX_ELEMENTOS = 4;
const ids = (l, n) => (l || []).slice(0, n).map((x) => x.id);

export const temImagem = (i) => i.imagemIds.length > 0;
export const porAnalisar = (i) => temImagem(i) && ((i.ia.estado === 'pendente' && !i.ia.sugestoes) || (i.ia.estado !== 'pendente' && !i.ia.vetor));
export const porConferir = (i) => i.ia.estado === 'pendente' && !!i.ia.sugestoes;
export const emDuvida = (i) => i.ia.estado === 'duvida' && !i.ia.adiada && !!i.ia.sugestoes;
export const estiloAberto = (i) => i.ia.estado === 'duvida';

/** Retira dos campos o que veio de uma sugestão ainda não confirmada. */
export function limparSugestoes(i) {
  const s = i.ia.sugestoes;
  if (s && i.ia.estado !== 'confirmada') {
    for (const c of ['estilos', 'temas', 'elementos']) {
      const sug = new Set((s[c] || []).map((x) => x.id));
      i[c] = i[c].filter((id) => !sug.has(id));
    }
    if (s.cor && i.cor === s.cor.id) i.cor = null;
  }
  return i;
}

/** Junta o resultado da análise à ideia sem tocar no que o usuário já marcou. */
export function aplicarAnalise(i, a) {
  const { vetor, ...sugestoes } = a;
  i.ia = { ...i.ia, vetor: vetor || null };
  if (i.ia.estado === 'confirmada') return i;
  i.ia.sugestoes = sugestoes;
  if (!i.temas.length) i.temas = ids(a.temas, MAX_TEMAS);
  if (!i.elementos.length) i.elementos = ids(a.elementos, MAX_ELEMENTOS);
  if (!i.cor && a.cor) i.cor = a.cor.id;
  if (i.estilos.length) return i;
  if (a.confianca === 'alta' && a.estilos?.length) {
    i.ia.estado = 'pendente';
    i.estilos = [a.estilos[0].id];
  } else {
    i.ia.estado = 'duvida';
  }
  return i;
}

/** O usuário disse que está certo (ou escolheu o estilo). Só isto alimenta o aprendizado. */
export function confirmarIdeia(i, estilos = null) {
  if (estilos) i.estilos = estilos;
  const { adiada, ...ia } = i.ia;
  i.ia = { ...ia, estado: 'confirmada' };
  return i;
}

/** Edição manual dos estilos: escolher confirma; esvaziar deixa em aberto. */
export function escolherEstilos(i, estilos) {
  i.estilos = estilos;
  if (i.ia.estado === 'sem-imagem') return i;
  if (estilos.length) return confirmarIdeia(i);
  i.ia = { ...i.ia, estado: 'duvida', adiada: true };
  return i;
}

export function adiarIdeia(i) {
  i.ia = { ...i.ia, estado: 'duvida', adiada: true };
  return i;
}

/** Volta à fila de análise: ao trocar a imagem de capa ou ao refazer tudo. */
export function recomecarAnalise(i) {
  if (!temImagem(i)) {
    i.ia = { estado: 'sem-imagem', sugestoes: null, vetor: null };
  } else if (i.ia.estado === 'confirmada') {
    i.ia = { ...i.ia, vetor: null };
  } else {
    limparSugestoes(i);
    i.ia = { estado: i.estilos.length ? 'confirmada' : 'pendente', sugestoes: null, vetor: null };
  }
  return i;
}

/** Exemplos para o aprendizado: apenas ideias confirmadas, com vetor e estilo. */
export const exemplosDe = (ideias) => ideias
  .filter((i) => i.ia.estado === 'confirmada' && i.ia.vetor && i.estilos.length)
  .map((i) => ({ vetor: i.ia.vetor, estilos: i.estilos, temas: i.temas, elementos: i.elementos, cor: i.cor }));

/** Ideia sem imagem que ganha a primeira, ou que perde todas. */
export function ajustarImagens(i, imagemIds) {
  const capa = i.imagemIds[0];
  i.imagemIds = imagemIds;
  if (imagemIds[0] === capa) return i;
  if (i.ia.estado === 'sem-imagem') i.ia = { ...i.ia, estado: i.estilos.length ? 'confirmada' : 'pendente', sugestoes: null, vetor: null };
  return recomecarAnalise(i);
}
