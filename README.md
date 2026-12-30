# Meu Flash

App pessoal para guardar, organizar, buscar e simular ideias de tatuagem. Funciona sem internet, e as imagens não saem do aparelho.

## Como usar

- **Adicionar:** escolha imagens da galeria, tire uma foto, cole ou use o "Compartilhar" de outro app. Também dá para guardar uma ideia só com texto.
- **Reconhecer:** o app sugere estilo, temas e elementos. Quando fica em dúvida, pergunta em "Me ajuda a decidir". O que você responde melhora as próximas sugestões.
- **Buscar:** escreva uma frase, como "caveira old school no antebraço", ou combine filtros e a silhueta do corpo.
- **Meu corpo:** adicione fotos suas e experimente desenhos sobre a pele. É uma prévia, não substitui o decalque do tatuador.

## Instalar no Android

1. Abra o endereço do app no Chrome, com internet. Ele precisa ser `https`.
2. No menu do Chrome, toque em "Instalar app" ou "Adicionar à tela inicial".
3. Deixe aberto até o reconhecimento terminar de baixar (57 MB, de preferência no Wi-Fi). Se a rede cair, ele continua de onde parou.

Depois disso o app abre e reconhece imagens sem internet. Quando houver versão nova, aparece um aviso com o botão "Atualizar"; suas ideias são mantidas.

## Backup

As ideias só existem no aparelho. Limpar os dados do navegador ou desinstalar o app apaga tudo.

1. Em **Ajustes > Backup**, toque em "Salvar backup".
2. Escolha o Google Drive e a pasta em que quer guardar.
3. Confira no Drive se o arquivo `.zip` chegou.

Para trazer de volta, em qualquer aparelho, use "Restaurar backup" e escolha o arquivo. Ele soma ao que já existe, sem duplicar. O backup contém as fotos do seu corpo, a menos que você desmarque essa opção: não o deixe em pasta compartilhada.

## Gerar o app

Requer Node 20 ou mais novo.

```
npm ci
npm test
npm run build
npm run servir
```

O build cria:

- `dist/pwa/`: o app para publicar em um site `https`. Funciona também em subpasta, como `https://exemplo.github.io/nome-do-repositorio/`.
- `dist/meu-flash.html`: o app inteiro em um arquivo, para abrir no Chrome ou Edge do computador. Ele tem seu próprio acervo; use o backup para levar as ideias de um lado para o outro.
- `dist/licencas.txt`: licenças de terceiros, também em Ajustes > Sobre.

Mudar o endereço do site faz o app começar vazio: salve um backup antes. Os testes no navegador (`npm run e2e`) precisam do Playwright instalado.
