// Última palavra digitada antes de a página fechar ou recarregar. O banco é assíncrono e não termina a gravação
// nesse instante; localStorage é imediato. Na abertura seguinte o texto vai para o banco e o diário some.
import * as db from '../db.js';

const CHAVE = 'meu-flash-digitado';
const fontes = new Set();

/** fonte() devolve null ou { ideia: id, campos: { titulo, ... } } ou { rascunho: {...} }. Devolve o cancelamento. */
export function vigiarTexto(fonte) {
  fontes.add(fonte);
  return () => fontes.delete(fonte);
}

globalThis.addEventListener?.('pagehide', () => {
  try {
    const l = [...fontes].map((f) => f()).filter(Boolean);
    if (l.length) localStorage.setItem(CHAVE, JSON.stringify(l));
  } catch { /* sem localStorage: vale a gravação normal */ }
});
// A página voltou da memória do navegador, com os campos intactos.
globalThis.addEventListener?.('pageshow', (e) => { if (e.persisted) try { localStorage.removeItem(CHAVE); } catch { /* ok */ } });

export async function recuperarTexto() {
  let l;
  try { l = JSON.parse(localStorage.getItem(CHAVE) || '[]'); } catch { l = []; }
  for (const x of Array.isArray(l) ? l : []) {
    if (x.rascunho) await db.ajustes.salvar('rascunho', x.rascunho);
    else if (x.ideia && x.campos) {
      const atual = await db.ideias.obter(x.ideia);
      const novos = Object.entries(x.campos).filter(([k, v]) => atual && ['titulo', 'notas', 'tatuador', 'link'].includes(k) && typeof v === 'string' && atual[k] !== v);
      if (novos.length) await db.mudarIdeia(x.ideia, (o) => { Object.assign(o, Object.fromEntries(novos)); });
    }
  }
  try { localStorage.removeItem(CHAVE); } catch { /* ok */ }
}
