// Fluxos de backup na tela: exportar, importar e lembrar.
import * as db from '../db.js';
import { h, botao, plural, tamanhoLegivel } from './dom.js';
import { abrirFolha } from './folha.js';
import { avisar, avisarErro } from './avisos.js';
import { estado } from './estado.js';
import { suspender } from './fila.js';
import { exportar, importar, nomeDoArquivo, textoDoLembrete } from '../backup.js';

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Folha que mostra andamento e não some enquanto o trabalho corre. */
function andamento(titulo) {
  const barra = h('div.progresso', null, h('i'));
  const texto = h('p', { role: 'status' }, 'Começando…');
  const f = abrirFolha({ titulo, classe: 'dialogo', conteudo: h('div.dialogo-miolo', null, texto, barra) });
  return {
    passo: ({ feito, total }) => { texto.textContent = `${feito} de ${total}`; barra.firstChild.style.transform = `scaleX(${total ? feito / total : 1})`; },
    fechar: f.fechar,
  };
}

const usados = new Set();
const abortou = (e) => e?.name === 'AbortError';

/**
 * Os caminhos possíveis neste navegador, do mais direto ao mais simples. Cada um só roda a partir de um
 * toque e recebe o arquivo já pronto, porque a permissão do toque expira em poucos segundos.
 */
export function caminhosDeEntrega(arquivo) {
  const lista = [];
  let pode = false;
  try { pode = !!navigator.canShare?.({ files: [arquivo] }); } catch { /* não aceita arquivos */ }
  if (pode) {
    lista.push({ id: 'compartilhar', rotulo: 'Salvar backup', dica: 'Abre as opções do aparelho. Escolha o Drive e a pasta.', async rodar() {
      await navigator.share({ files: [arquivo], title: arquivo.name });
      return { certeza: false, texto: 'Arquivo entregue. Confira se chegou ao Drive.' };
    } });
  }
  if (typeof globalThis.showSaveFilePicker === 'function') {
    lista.push({ id: 'seletor', rotulo: 'Salvar backup', dica: 'Escolha onde salvar. No Android, o Drive aparece no menu do seletor.', async rodar() {
      const alca = await globalThis.showSaveFilePicker({ suggestedName: arquivo.name, types: [{ description: 'Backup do Meu Flash', accept: { 'application/zip': ['.zip'] } }] });
      const w = await alca.createWritable();
      try { await w.write(arquivo); await w.close(); } catch (e) { await w.abort?.().catch(() => {}); throw e; }
      let lido = null;
      for (let k = 0; k < 4; k++) {
        try { lido = (await alca.getFile()).size; } catch { lido = null; }
        if (lido === arquivo.size) break;
        await new Promise((ok) => setTimeout(ok, 500)); // provedores de nuvem demoram a refletir a gravação
      }
      if (lido === null) return { certeza: false, texto: 'Arquivo gravado, mas não consegui conferir daqui. Veja se ele aparece no Drive.' };
      if (lido !== arquivo.size) throw new Error(`gravação incompleta: ${lido} de ${arquivo.size}`);
      return { certeza: true, texto: `Backup salvo e conferido: ${alca.name || arquivo.name}.` };
    } });
  }
  lista.push({ id: 'baixar', rotulo: 'Salvar backup', dica: 'O arquivo vai para Downloads.', async rodar() {
    baixar(arquivo, arquivo.name);
    return { certeza: false, texto: 'Arquivo entregue em Downloads. No app Drive, toque em + > Fazer upload e escolha o arquivo.' };
  } });
  return lista;
}

/** Folha de backup: o zip é preparado ao abrir, e o botão só acende quando ele está pronto. Devolve true se o arquivo saiu. */
export async function exportarAgora() {
  const [fotos, sims, recusa] = await Promise.all([db.fotosCorpo.listar(), db.simulacoes.listar(), db.ajustes.obter('semEnvioDireto', null)]).catch(() => [[], [], null]);
  const temCorpo = fotos.length + sims.length > 0;
  if (!temCorpo && !estado.ideias.length && !estado.colecoes.length) {
    avisar('Ainda não há nada para salvar. Guarde uma ideia primeiro.');
    return false;
  }
  const nImagens = new Set(estado.ideias.flatMap((i) => i.imagemIds)).size;
  let arquivo = null;
  let caminhos = [];
  let vez = 0;
  let semEnvio = recusa;
  let entregue = false;
  let ocupado = false;

  const barra = h('div.progresso', null, h('i'));
  const situacao = h('p', { role: 'status' });
  const dica = h('p.nota');
  const conteudo = h('p.conteudo-backup');
  const falta = h('p', { hidden: true });
  const salvar = botao('Salvar backup', { icone: 'subir', tipo: 'primario largo', disabled: true, aoTocar: () => entregar(caminhos[0]) });
  const baixarBt = botao('Baixar arquivo', { icone: 'baixar', disabled: true, aoTocar: () => entregar(caminhos[caminhos.length - 1]) });
  const caixa = h('input', { type: 'checkbox', checked: true, onchange: () => preparar() });

  async function preparar() {
    const minha = ++vez;
    arquivo = null;
    salvar.disabled = baixarBt.disabled = true;
    barra.hidden = false;
    dica.textContent = '';
    falta.hidden = true;
    const partes = [plural(estado.ideias.length, 'ideia', 'ideias'), plural(nImagens, 'imagem', 'imagens'),
      ...(caixa.checked && temCorpo ? [plural(fotos.length, 'foto do corpo', 'fotos do corpo'), plural(sims.length, 'simulação', 'simulações')] : [])];
    conteudo.textContent = `Vão no arquivo ${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}.`;
    situacao.textContent = 'Preparando o arquivo…';
    try {
      const blob = await exportar({ comCorpo: caixa.checked, aoProgredir: ({ feito, total }) => {
        if (minha === vez) barra.firstChild.style.transform = `scaleX(${total ? feito / total : 1})`;
      }, aoFalhar: (n) => {
        if (minha !== vez) return;
        falta.textContent = `${plural(n, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos')} neste aparelho. O resto está no backup; guarde também os backups anteriores.`;
        falta.hidden = false;
      } });
      if (minha !== vez) return;
      const nome = nomeDoArquivo(new Date(), usados);
      usados.add(nome);
      arquivo = new File([blob], nome, { type: 'application/zip' });
      // Se esta versão do navegador já recusou enviar .zip, não oferece de novo; uma versão nova tenta outra vez.
      caminhos = caminhosDeEntrega(arquivo).filter((c) => !(c.id === 'compartilhar' && semEnvio === navigator.userAgent));
      barra.hidden = true;
      situacao.textContent = `Pronto: ${nome}, ${tamanhoLegivel(blob.size)}.`;
      dica.textContent = caminhos[0].dica;
      salvar.disabled = baixarBt.disabled = false;
    } catch (e) {
      if (minha !== vez) return;
      barra.hidden = true;
      situacao.textContent = 'Não consegui preparar o arquivo.';
      avisarErro(e, { texto: 'Tentar de novo', fn: preparar });
    }
  }

  async function entregar(caminho) {
    if (!arquivo || ocupado) return;
    ocupado = true;
    salvar.disabled = baixarBt.disabled = true;
    try {
      const r = await caminho.rodar();
      entregue = true;
      const agora = Date.now();
      if (r.certeza) {
        await db.ajustes.salvar('ultimoBackup', agora);
        await db.ajustes.salvar('entregaPorConferir', null);
      } else {
        await db.ajustes.salvar('entregaPorConferir', agora);
        await adiarLembrete();
      }
      await folha.fechar();
      avisar(r.texto, { duracao: 12000 });
    } catch (e) {
      if (abortou(e)) { situacao.textContent = 'Nada foi salvo. O arquivo continua pronto.'; return; }
      console.warn(`Caminho ${caminho.id} falhou`, e);
      if (caminho.id === 'baixar') { avisarErro(e); return; }
      if (caminho.id === 'compartilhar' && ['NotAllowedError', 'TypeError'].includes(e?.name)) {
        semEnvio = navigator.userAgent;
        db.ajustes.salvar('semEnvioDireto', semEnvio).catch(() => {});
      }
      caminhos = caminhos.filter((c) => c !== caminho);
      situacao.textContent = caminho.id === 'compartilhar' ? 'O envio direto não funcionou neste navegador. Toque em Salvar backup de novo para usar outro caminho.' : 'Não consegui gravar nesse lugar. Toque em Salvar backup de novo: o arquivo vai para Downloads.';
      dica.textContent = caminhos[0].dica;
    } finally {
      ocupado = false;
      salvar.disabled = baixarBt.disabled = !arquivo;
    }
  }

  const folha = abrirFolha({
    titulo: 'Salvar backup', classe: 'dialogo',
    conteudo: h('div.dialogo-miolo', null,
      temCorpo && h('label.marcar', null, caixa, h('span', null, h('strong', null, 'Incluir fotos do meu corpo e simulações'),
        h('span', null, `${plural(fotos.length, 'foto', 'fotos')} e ${plural(sims.length, 'simulação', 'simulações')}. Se desmarcar, elas não vão no arquivo e só continuam existindo neste aparelho.`))),
      conteudo,
      h('div.preparo', null, situacao, barra, falta, dica),
      h('div.pilha-botoes', null, salvar, baixarBt)),
  });
  preparar();
  await folha.fechada;
  vez += 1; // cancela um preparo em curso
  arquivo = null;
  return entregue;
}

/** O usuário conferiu que o arquivo entregue chegou ao destino. */
export async function confirmarEntrega() {
  const quando = await db.ajustes.obter('entregaPorConferir', null);
  if (!quando) return;
  await db.ajustes.salvar('ultimoBackup', quando);
  await db.ajustes.salvar('entregaPorConferir', null);
}

export async function importarArquivo(arquivo) {
  const a = andamento('Trazendo o backup');
  suspender(true);
  try {
    const r = await importar(arquivo, { aoProgredir: a.passo });
    await a.fechar();
    const partes = [
      r.ideias.novas && plural(r.ideias.novas, 'ideia nova', 'ideias novas'),
      r.ideias.atualizadas && plural(r.ideias.atualizadas, 'ideia atualizada', 'ideias atualizadas'),
      r.fotosCorpo && plural(r.fotosCorpo, 'foto do corpo', 'fotos do corpo'),
      r.simulacoes && plural(r.simulacoes, 'simulação', 'simulações'),
    ].filter(Boolean);
    avisar(`${partes.length ? `Trouxe ${partes.join(', ')}.` : !r.total ? 'Este backup está vazio.' : r.ignoradas ? 'Nada novo entrou.' : 'Tudo deste backup já estava aqui.'}${r.ignoradas ? ` ${plural(r.ignoradas, 'item não pôde ser lido', 'itens não puderam ser lidos')}.` : ''}`, { duracao: 9000 });
    return r;
  } catch (e) {
    await a.fechar();
    if (e?.codigo === 'sem-espaco') e.message = 'O aparelho ficou sem espaço no meio da restauração. O que já veio continua aqui; libere espaço e restaure o mesmo arquivo para completar.';
    avisarErro(e);
    return null;
  } finally { suspender(false); }
}

export async function lembreteDeBackup() {
  const [ultimo, adiadoAte] = await Promise.all([db.ajustes.obter('ultimoBackup', 0), db.ajustes.obter('lembreteAdiado', 0)]);
  return textoDoLembrete({ ideias: estado.ideias, ultimo, adiadoAte });
}
export const adiarLembrete = () => db.ajustes.salvar('lembreteAdiado', Date.now() + 7 * 864e5).catch(() => {});
