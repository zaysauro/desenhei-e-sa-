# Desenhei e saí correndo..

Editor visual baseado no Excalidraw, com gerenciamento de camadas e biblioteca de podcasts RSS.

## Recursos

- Seleção múltipla de camadas com Ctrl/⌘ + clique, contagem de elementos e mesclagem seletiva.
- Atualização individual dos feeds RSS sem precisar cadastrá-los novamente, preservando até 100 episódios por origem mesmo quando o feed publica apenas os mais recentes.
- Validação de feeds sem episódios de áudio e normalização de URLs para evitar cadastros duplicados por variações simples.
- Controle de volume e velocidade de reprodução (0,75× a 2×) no mini player.
- Favoritos de episódios e filtro para visualizar somente os favoritos.
- Salvamento otimizado do progresso do áudio: intervalos de 10 segundos e gravação precisa ao pausar, trocar de episódio ou terminar.

- Canvas infinito com ferramentas do Excalidraw.
- Camadas com criação, renomeação, visibilidade, ordenação, exclusão e mesclagem.
- Novos elementos associados à camada ativa.
- Salvamento automático local no navegador e atalho Ctrl/⌘ + S.
- Importação e exportação de desenhos em JSON compatível com Excalidraw.
- Mini player persistente com play/pause, anterior/próximo, progresso e retomada.
- Até cinco origens RSS/XML, com lista de episódios e busca.

## Persistência

Desenhos, camadas, feeds, favoritos, velocidade e posição de reprodução são salvos no `localStorage` do navegador. Os dados permanecem no mesmo navegador e dispositivo; limpar os dados do site ou trocar de dispositivo pode removê-los. Exporte seus desenhos regularmente como backup.

## RSS e CORS

O app tenta buscar o feed diretamente e, se o navegador bloquear a requisição por CORS, tenta o proxy público AllOrigins. Alguns provedores podem bloquear ambos. Para uso confiável em produção, recomenda-se adicionar uma função server-side própria para buscar e normalizar feeds.

## Deploy na Vercel

O repositório inclui `vercel.json` com build `npm run build` e saída `dist`. Importe o repositório na Vercel e mantenha esses valores como padrão. Cada push na branch conectada pode gerar um deploy conforme as configurações do projeto.

## Estado do projeto

O pipeline de integração contínua executa instalação e build de produção a cada atualização da branch `main`.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Licenças

O editor usa o pacote oficial `@excalidraw/excalidraw`, distribuído sob licença MIT. Consulte as licenças dos pacotes instalados antes de redistribuir.
