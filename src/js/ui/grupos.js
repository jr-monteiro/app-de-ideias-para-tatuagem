// Ponte entre o catálogo e os campos da ideia: nome, lista e campo de cada grupo.
import { ESTILOS, TEMAS, ELEMENTOS, CORES, PARTES, TAMANHOS, SITUACOES } from '../catalogo.js';

export const GRUPOS = {
  estilos: { campo: 'estilos', lista: ESTILOS, nome: 'Estilo', plural: 'Estilos', varios: true },
  temas: { campo: 'temas', lista: TEMAS, nome: 'Tema', plural: 'Temas', varios: true },
  elementos: { campo: 'elementos', lista: ELEMENTOS, nome: 'Elemento', plural: 'Elementos', varios: true, livre: true },
  partes: { campo: 'partes', lista: PARTES, nome: 'Parte do corpo', plural: 'Partes do corpo', varios: true },
  cores: { campo: 'cor', lista: CORES, nome: 'Cor', plural: 'Cor', varios: false },
  tamanhos: { campo: 'tamanho', lista: TAMANHOS, nome: 'Tamanho', plural: 'Tamanho', varios: false },
  situacoes: { campo: 'situacao', lista: SITUACOES, nome: 'Situação', plural: 'Situação', varios: false },
};

const indices = Object.fromEntries(Object.entries(GRUPOS).map(([k, g]) => [k, new Map(g.lista.map((x) => [x.id, x]))]));

export const item = (grupo, id) => indices[grupo]?.get(id) || null;

/** Nome legível; elemento em texto livre é o próprio nome. */
export const nome = (grupo, id) => item(grupo, id)?.nome || id;

/** Nome sem o complemento entre parênteses, para espaços curtos. */
export const nomeCurto = (grupo, id) => nome(grupo, id).replace(/\s*\([^)]*\)\s*$/, '');

export function valores(ideia, grupo) {
  const v = ideia[GRUPOS[grupo].campo];
  return Array.isArray(v) ? v : v ? [v] : [];
}

export function definir(ideia, grupo, ids) {
  const g = GRUPOS[grupo];
  if (g.varios) ideia[g.campo] = [...ids];
  else ideia[g.campo] = ids[0] || (grupo === 'situacoes' ? 'ideia' : null);
}
