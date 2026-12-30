// Dados embutidos no arquivo único: base64 de gzip dentro de <script type="application/octet-stream">.

/** Response com o conteúdo já descompactado. */
export async function abrirEmbutido(id) {
  const no = document.getElementById(id);
  if (!no) throw new Error(`Falta ${id} no arquivo`);
  return new Response(fluxoDeBase64(no.textContent).pipeThrough(new DecompressionStream('gzip')));
}

/** Base64 em pedaços, para não dobrar dezenas de MB na memória de uma vez. */
function fluxoDeBase64(t) {
  const texto = t.trim();
  const passo = 4 * 262144;
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i >= texto.length) { c.close(); return; }
      const b = atob(texto.slice(i, i + passo));
      const u = new Uint8Array(b.length);
      for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k);
      i += passo;
      c.enqueue(u);
    },
  });
}
