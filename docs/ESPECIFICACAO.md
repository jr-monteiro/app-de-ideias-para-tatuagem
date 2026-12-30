# Meu Flash: especificação e contratos

App pessoal (um único usuário) para guardar, organizar e buscar ideias de tatuagem e simular desenhos sobre fotos do próprio corpo.
Interface em português do Brasil. Datas dd/mm/aaaa; valores R$ 1.234,56.

## Decisões fechadas
- Tudo fica **no aparelho**: IndexedDB, sem servidor, sem conta, sem telemetria, **nenhuma requisição externa em execução** (CSP bloqueia).
- Funciona offline no celular (prioridade, 360 px+) e no PC.
- Reconhecimento por modelo local: codificador de imagem do TinyCLIP (ViT-40M-32-Text-19M-LAION400M, licença MIT) em ONNX int8, com onnxruntime-web WASM. Os vetores de texto das categorias são pré-calculados; o codificador de texto não vai no app.
- O app **pergunta só na dúvida** e **aprende com as correções** (vizinhos mais próximos sobre os vetores das ideias confirmadas).
- Código-fonte em módulos ES simples, sem framework. `esbuild` gera duas saídas:
  - `dist/pwa/`: PWA instalável (index.html, manifest, service worker que guarda tudo, inclusive o modelo).
  - `dist/meu-flash.html`: arquivo único, com tudo embutido (JS, CSS, fontes, wasm, modelo), que abre por duplo clique em file://.
- Visual: estúdio de tatuagem, escuro, um só tema. Fundo tinta quase preta esverdeada, texto osso, um vermelhão de flash tradicional como único acento. As imagens são protagonistas. Fontes via @fontsource, embutidas. Sem emoji como ícone, sem gradiente roxo, sem caixa-alta espaçada. Alvos de toque >= 44 px, foco visível, AA, prefers-reduced-motion.

## Estrutura e donos
| Arquivo | Dono |
|---|---|
| src/js/catalogo.js, src/js/silhueta.js | Agente CATALOGO |
| src/index.html, src/css/*, src/js/app.js, src/js/db.js, src/js/backup.js, src/js/ui/* (exceto ui/simulador.js), src/manifest.webmanifest, src/sw.js, src/icones/*, package.json, ferramentas/build.mjs | Agente INTERFACE |
| src/js/ia.js, src/js/busca.js, modelo/*, ferramentas/exportar_modelo.py e afins | Agente IA |
| src/js/simulador.js, src/js/ui/simulador.js, src/css/simulador.css | Agente SIMULADOR |
| testes/<seu-modulo>* | cada dono |

Ninguém edita arquivo de outro dono. Precisa de mudança: relate no relatório final. Módulo ainda inexistente: programe contra o contrato abaixo.
package.json é da INTERFACE; os demais relatam as dependências (já previstas: esbuild, onnxruntime-web, fflate, @fontsource/*).
Testes unitários com `node --test`.

## Contratos

### catalogo.js (dados puros, sem DOM; importável em Node)
```js
export const ESTILOS = [{ id:'old-school', nome:'Old school (tradicional americano)', descricao, comoReconhecer, prompts:['an old school american traditional tattoo of a rose, bold black outlines...'], confundeCom:['neotradicional'], sinonimos:[...] }]
export const TEMAS   = [{ id:'animais', nome, prompts:[...], sinonimos:[...] }]
export const ELEMENTOS = [{ id:'caveira', nome:'Caveira', temas:['morte'], prompts:[...], sinonimos:['crânio','skull'] }]
export const CORES   = [{ id:'colorida'|'preto-cinza'|'preto', nome, prompts }]
export const PARTES  = [{ id:'antebraco-interno', nome:'Antebraço (interno)', grupo:'Braço', vista:'frente'|'costas'|'ambas', sinonimos:[...] }]
export const TAMANHOS = [{ id:'pequena'|'media'|'grande'|'fechamento', nome, descricao }]
export const SITUACOES = [{ id:'ideia'|'quero'|'agendada'|'feita', nome }]
export const DIFERENCAS = { 'neotradicional|old-school': { pergunta, a:{id,dica}, b:{id,dica} } } // chave: ids em ordem alfabética unidos por |
export function diferenca(idA, idB)  // objeto acima ou null
export function porId(lista, id)
```
### silhueta.js
```js
export function criarSilhueta({ vista:'frente'|'costas', selecionadas:Set, contagens:{idParte:n}, aoAlternar(idParte) }) // -> HTMLElement com SVG; método .atualizar({selecionadas, contagens}); regiões são botões acessíveis por teclado
```
### db.js (IndexedDB 'meu-flash' v1; tudo async; ids via crypto.randomUUID com alternativa)
```js
Ideia = { id, titulo, notas, link, tatuador, imagemIds:[], estilos:[], temas:[], elementos:[] /* ids de ELEMENTOS ou texto livre */, cor:null|id, partes:[], tamanho:null|id, situacao:'ideia', favorita:false, colecoes:[],
          ia:{ estado:'sem-imagem'|'pendente'|'duvida'|'confirmada', sugestoes:null|Analise, vetor:null|Float32Array }, criadaEm, atualizadaEm } // datas: Date.now()
Imagem = { id, blob, mini, largura, altura }       // blob reduzido a <= 1600 px; mini <= 480 px
Colecao = { id, nome, criadaEm }
FotoCorpo = { id, titulo, parte, blob, mini, largura, altura, notas, criadaEm }
Simulacao = { id, titulo, fotoCorpoId, ideiaId, imagemId, camadas:[Camada], previa:Blob, criadaEm, atualizadaEm }
export const ideias, imagens, colecoes, fotosCorpo, simulacoes // cada: { listar(), obter(id), salvar(obj)->obj com id, apagar(id) }
export const ajustes // { obter(chave, padrao), salvar(chave, valor) }
export async function guardarImagem(blob) -> Imagem     // respeita orientação EXIF, reduz, gera mini
export async function prepararImagem(blob); export class ErroApp // usados também pelo simulador
export function aoMudar(fn) -> cancelar                 // avisa {loja, id}
```
### ia.js
```js
Analise = { estilos:[{id,p}], temas:[{id,p}], elementos:[{id,p}], cor:{id,p}, confianca:'alta'|'duvida', candidatos:[idEstilo,...2 ou 3], vetor:Float32Array(512) }
export async function carregar(aoProgredir) // idempotente; aoProgredir({feito,total})
export function disponivel() -> bool
export async function analisar(blob, { exemplos }={}) -> Analise   // exemplos: [{vetor, estilos, temas, elementos, cor}] das ideias confirmadas
export function semelhantes(vetor, ideias, n=12) -> [{ideia, s}]
export function configurar({ modelo:url|ArrayBuffer, wasm:url|ArrayBuffer }) // o build define; padrão: './modelo/visao.onnx' e './modelo/*.wasm'
```
Roda sem travar a tela (Web Worker por blob ou ort proxy se possível; numThreads=1, sem depender de COOP/COEP).
modelo/: visao.onnx, vetores.json (ou .js) com vetores de texto e escala, gerado a partir dos `prompts` de catalogo.js.
### busca.js (puro, sem DOM)
```js
export function normalizar(t)  // minúsculas, sem acento
export function buscar(ideias, { texto:'', estilos:[], temas:[], elementos:[], cores:[], partes:[], tamanhos:[], situacoes:[], colecao:null, favoritas:false, ordem:'recentes'|'antigas'|'relevancia'|'titulo' }) -> { itens:[Ideia], contagens:{estilos:{id:n},temas,elementos,cores,partes,tamanhos,situacoes} }
export function sugerirTermos(texto, ideias) -> [{tipo, id, nome}]
export function interpretar(texto) -> { filtros, resto } // "caveira old school no antebraço em preto" vira filtros reconhecidos + texto livre
```
Dentro de um grupo de filtro: OU; entre grupos: E. Sinônimos, prefixos e erro de digitação leve. Contagem de cada grupo ignora o próprio grupo.
### simulador.js (motor, canvas, sem depender da interface)
```js
Camada = { id, imagemId, x, y /* centro, 0..1 da foto */, escala /* largura/larguraFoto */, rotacao /* rad */, espelhada, opacidade, malha:null|{cols,linhas,pontos:[[dx,dy],...]}, curvatura:0..1 /* cilindro */, eixoCurvatura /* rad */, removerFundo:bool, limiarFundo:0..1, modo:'tinta'|'cor', desbotado:0..1, mascara:null|Blob /* áreas apagadas, no espaço da foto */,
           /* opcionais: */ recorte, ladoCurvatura, arcoCurvatura, ideiaId }
export function extrairTinta(bitmap, {limiar, modo}) -> canvas com alfa  // papel branco vira transparente
export function renderizar(canvas, foto, camadas, recursos:Map<imagemId,ImageBitmap>, {selecionada, qualidade}) 
export function pontoNaCamada(x,y,camada,...) ; export function novaCamada(imagemId)
```
### ui/simulador.js
```js
export async function abrirSimulador(container, { fotoCorpoId?, ideiaId?, imagemId?, simulacaoId?, aoFechar })
export async function telaMeuCorpo(container, { aoAbrir }) // galeria "Meu corpo": adicionar/editar fotos por parte, simulações salvas
```
Rota da INTERFACE: abas **Ideias**, **Buscar** (filtros + silhueta), **Meu corpo**, **Ajustes**; botão central Adicionar.

## Erros
Sem IndexedDB, sem espaço, modelo não carregou, imagem ilegível (HEIC sem suporte): mensagem clara em português com o que fazer; nunca perder o que foi digitado. Sem IA, tudo o mais funciona com marcação manual.

## Privacidade
Fotos do corpo nunca saem do aparelho, salvo no backup que o usuário exporta. Nada de fotos reais de pessoas no repositório; testes usam imagens sintéticas.
Dado externo (texto digitado, backup importado) entra como texto (textContent), nunca HTML.
