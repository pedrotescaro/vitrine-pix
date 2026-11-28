# Decisões

Registro curto de decisões e suposições. Formato: data, decisão, motivo, alternativa descartada.

## 2026-11-27: Gateway Juntos Se Faz em vez de Pagsmile

Motivo: sandbox self-service e documentação pública. Pagsmile exige contato comercial e KYC.
Alternativa: integrar as duas. Fica como próximo passo via interface `PaymentGateway`.

## 2026-11-27: Banco próprio como fonte da verdade

Motivo: o staging não persiste dados nem valida transições.
Consequência: máquina de estados e histórico (`PaymentEvent`) no nosso back-end.

## 2026-11-27: Assinatura de webhook por HMAC SHA-256 (suposição)

Motivo: a documentação não descreve payload nem assinatura de webhook.
Decisão: header `x-signature` com HMAC SHA-256 do corpo bruto usando `WEBHOOK_SECRET`. Se o gateway documentar outro formato, trocar só o verificador.

## 2026-11-27: EJS (SSR) em vez de React/Next

Motivo: EJS é requisito da vaga e SSR reduz trabalho de front no prazo. Interatividade com JS vanilla (polling e copiar código).
Alternativa: Next.js, que eu já uso no Stacklyst. Descartado para alinhar com a stack da empresa.

## 2026-11-27: Spec Kit v1.4.5 com Codex (padrão) e Claude Code

Motivo: fluxo spec-driven rastreável; os dois agentes compartilham os mesmos artefatos.

## 2026-11-27: `gatewayPaymentId` sem índice único; webhook busca por `reference`

Motivo: os exemplos da documentação mostram o mesmo id em todas as criações e o staging não persiste. Um unique quebraria a segunda compra.
Alternativa: unique no id do gateway. Rever depois da Fase 0 se os ids reais forem únicos.

## 2026-11-27: Simulador ligado por `ENABLE_SIMULATOR`, não só por `NODE_ENV`

Motivo: o Pix do staging não é pagável e o gateway não entrega webhooks. Sem o simulador, o avaliador nunca vê um pagamento aprovado na demo hospedada.
Proteção: exige login, só atua em pagamentos do próprio usuário, respeita a máquina de estados e registra `source=simulator`. Em produção real a flag fica `false` e a rota não existe.

## 2026-11-27: "Atualizar status" como reconciliação defensiva

Motivo: `GET /payments/:id` do staging devolve dados demonstrativos (sempre `pending`). A rota fica pronta para um gateway real e só aplica transições válidas.

## 2026-11-27: Node.js 24 LTS em vez de 22

Motivo: é a versão instalada na máquina de desenvolvimento e é LTS ativa. Evita diferença entre local, Docker e CI.

## 2026-11-27: Logo em SVG com texto em fonte do sistema

Motivo: SVG escala sem perder qualidade e serve de favicon e de logo no app. O texto usa Inter/Segoe UI/Arial em vez de curvas, então pode variar um pouco entre máquinas.
Alternativa: converter o texto em caminhos (paths) num editor vetorial. Fica para a entrega, se der tempo.

## 2026-11-27: Commits sem coautoria de IA; uso de IA documentado

Motivo: preferência do autor. A transparência exigida pelo desafio fica no README (seção "Uso de inteligência artificial") e em `docs/AI_USAGE.md`.

## 2026-11-27: TypeScript 6.0 em vez de 7.0

Motivo: o TypeScript 7 (reescrito em Go) acabou de sair e o `typescript-eslint` ainda só aceita `<6.1`. Sem isso, o lint com regras de tipo quebraria.

## 2026-11-27: Prisma 7.10.1 (estável) com driver adapter `pg`

Motivo: a tag `latest` do pacote `prisma` aponta para uma release candidate (8.0.0-rc). Uso a última estável. No Prisma 7 a conexão é por driver adapter (`@prisma/adapter-pg`), sem motor binário.
Consequência: a CLI `prisma` fica em `dependencies` (não em dev), porque a imagem Docker roda `prisma migrate deploy` ao subir.

## 2026-11-27: Override do pacote `effect` para 3.22.5

Motivo: `npm audit` apontou ReDoS (alta) no `effect <=3.22.0`, dependência da CLI do Prisma. O conserto sugerido pelo npm rebaixava o Prisma para a 6. Forcei a versão corrigida da mesma major via `overrides` no package.json: `npm audit` ficou com 0 vulnerabilidades, e migrate e generate continuam funcionando.

## 2026-11-27: Docker Compose como ambiente local de avaliação

Motivo: com `NODE_ENV=production`, o `env.ts` exige o token e recusa os segredos de exemplo, o que bloquearia quem roda a demo direto do `.env.example`. O Compose usa `NODE_ENV=development` por padrão. Um deploy real define `production` com segredos de verdade.
Proteção extra: o logger só usa o pino-pretty se ele estiver instalado. Na imagem de produção, que não tem o pino-pretty, o log sai em JSON em vez de derrubar o processo.

## 2026-11-27: `createApp(deps)` com injeção de dependência

Motivo: o app recebe logger e checagem de banco prontos (na Fase 2, também o gateway). Testes usam versões falsas e rodam sem banco nem rede. É o mesmo "D" do SOLID usado no `PaymentGateway`.

## 2026-11-27: Corpo grande demais responde 413 `payload_too_large`

Motivo: o contrato inicial juntava JSON malformado e corpo grande no 400 `invalid_request`. O 413 é o status HTTP correto para corpo grande demais. Contrato atualizado.

## Melhoria futura: imagem Docker de ~770 MB

A CLI do Prisma (necessária para `migrate deploy`) traz cerca de 200 MB. Uma opção é rodar as migrations num container separado de "migrate" e tirar a CLI da imagem final.

## 2026-11-27: Fase 0 confirmou ids únicos no staging, mas mantemos sem índice único

Motivo: duas criações reais devolveram ids diferentes, ao contrário dos exemplos da documentação. Mesmo assim o staging não persiste dados nem promete unicidade, então `gatewayPaymentId` continua indexado e sem `@unique`. A identificação segura do pagamento é o nosso `reference` (UUID).
Evidência: `docs/gateway/samples.md`, gerado por `npm run gateway:samples`.

## 2026-11-27: Timeout do gateway NÃO é repetido

Motivo: se o gateway demorou, ele pode ter criado a cobrança e só não respondeu a tempo. Repetir arriscaria cobrança duplicada. O pagamento fica `FAILED` (`gateway_timeout`) e o comprador pode tentar de novo, o que gera outro pagamento com outro `reference`.
Só 429 e 5xx são repetidos (até 2 vezes, com espera de 300 ms e 900 ms): nesses casos o gateway disse claramente que não processou.
Falha de rede (DNS, conexão recusada) vira `gateway_unavailable`, sem retry.

## 2026-11-27: Tradução de status do gateway sem adivinhação

`pending`, `approved`, `declined`, `failed`, `cancelled`, `expired` e `refunded` viram o nosso enum. Os outros status que o staging conhece (`captured`, `confirmed`, `updated`, `deleted`) não existem no nosso modelo: viram erro `bad_request` (500 para o cliente) e são logados. A resposta é validada com Zod (`id` e `status` obrigatórios, `pix_code` opcional), porque a consulta do staging não traz `pix_code` nem `reference`.

## 2026-11-27: `isSettled` na API, em vez de `isFinal`

Motivo: na máquina de estados, APPROVED não é final (ainda pode virar REFUNDED). Mas, para o comprador, a compra já está resolvida, e a página de status deve parar de consultar (spec US2). A API expõe `isSettled` (status diferente de PENDING), e `isFinal` continua existindo na máquina de estados com o sentido estrito. Dois nomes para não misturar dois conceitos. Contrato e tasks atualizados.

## 2026-11-27: Testes separados em unit, integration e smoke

- `unit`: sem banco e sem rede, roda em qualquer lugar.
- `integration`: app real + banco `vitrine_test` + adapter real com o gateway simulado pelo nock. Um arquivo por vez, porque todos limpam o mesmo banco.
- `smoke`: chama o staging real, só com token e só quando rodado à mão (`npm run test:smoke`). Fica fora do `npm test` para a suíte não depender de rede nem gastar o limite de 120 req/min.

## 2026-11-27: Limitações do nock 15 com o `fetch` nativo

Encontradas na prática: (1) resposta montada por função (`.reply(201, () => ...)`) trava a requisição; (2) `.delay()` é ignorado. Nos testes, uso respostas fixas e capturo o corpo enviado no matcher. O timeout é testado com um `fetch` falso, que nunca responde e é injetado no adapter (a opção `fetch` existe para isso).

## 2026-11-27: Gravação de status com trava otimista

A mudança de status usa `updateMany({ where: { id, status: from } })` dentro de uma transação que também grava o `PaymentEvent`. Se outro processo mudou o status antes (ex.: um webhook na feature 003), nenhuma linha é atualizada e respondemos 409 em vez de sobrescrever.

## 2026-11-27: Páginas usam os mesmos services da API

O `pages.controller.ts` chama `ProductService` e `PaymentService`, os mesmos da API. A regra de negócio (preço do banco, PENDING antes do gateway, FAILED em erro) existe num lugar só, e página e API não divergem. O controller das páginas só decide o que renderizar.

## 2026-11-27: Polling recarrega a página em vez de atualizar o DOM

Quando a API diz `isSettled: true`, o `payment-status.js` recarrega a página e o servidor renderiza o novo estado. Assim os textos e as cores de cada status ficam só em `view-helpers.ts`, sem uma cópia em JavaScript para manter sincronizada. Custo: um recarregamento por pagamento, uma única vez.

## 2026-11-27: CSRF e mensagens flash ficam para a feature 002

Nesta feature não há conta nem sessão. Um ataque CSRF no formulário de compra só criaria um pagamento com nome e e-mail escolhidos pelo próprio atacante, sem afetar nenhuma vítima. Com login (feature 002), o CSRF passa a proteger a sessão e entra junto com o `csrf-csrf`. As mensagens flash também dependem de sessão; por enquanto, erros e confirmações aparecem na própria página.

## 2026-11-27: Rate limit de compra em memória, 10 por minuto por IP

Um contador compartilhado entre `POST /api/v1/payments` e `POST /produtos/:slug/comprar`. Protege a cota do gateway (120 req/min para o servidor inteiro). O contador em memória serve para uma instância; com várias, o próximo passo seria um store compartilhado (Redis). O limite é configurável por `createApp` (os testes usam valores próprios).

## 2026-11-27: CSP sem `upgrade-insecure-requests`

A política padrão do helmet manda o navegador trocar `http` por `https` nos recursos da página, o que quebra CSS e JS em `http://localhost`. Desliguei só essa diretiva. Em produção o site roda em HTTPS e o HSTS do helmet já força o redirecionamento.

## 2026-11-27: Versão nos arquivos estáticos (`?v=`)

CSS e JS ficam 1 hora em cache no navegador. Encontrado na prática: depois de mudar o CSS, o navegador continuou com o arquivo antigo. Agora os links levam `?v=<versão>`, gerada a cada subida do servidor, então um deploy novo força o download.

## 2026-11-27: Templates sem lógica de texto

Rótulos, tons e mensagens de status, mensagens de falha e o resumo da descrição ficam em `src/modules/pages/view-helpers.ts`, com testes unitários. Os templates EJS só montam a marcação. Cuidado registrado: comentário EJS não pode conter a sequência de fechamento de tag, porque ela encerra o comentário (aconteceu no `head.ejs`).

## 2026-11-27: Validação real do gateway com relatório regenerável

`npm run gateway:smoke` (`scripts/gateway-smoke.ts`) faz ~40 requisições reais ao staging, compara com a documentação e grava os resultados em `docs/gateway/TEST_REPORT.md`, entre marcadores; a análise escrita à mão fora dos marcadores é preservada. Sai com código 1 se um teste obrigatório falhar, o que permite usá-lo como checagem antes de uma demonstração. Timeout, queda de conexão, 429, 500 e 503 não são provocados no serviço de terceiros: ficam nos testes com mock, e o relatório diz isso explicitamente.
Resultado em 27/11: 33/33 testes reais passaram. Confirmado com evidência: sem idempotência (mesma `reference` → ids diferentes), sem persistência (aprovar e consultar → `pending`), `?reference=` não filtra (sempre `payments_demo`), transições contraditórias aceitas e id inventado devolvendo 200. Nenhuma mudança de arquitetura foi necessária: tudo já estava tratado.
Mantive os nomes de arquivo existentes em vez dos sugeridos no prompt de validação (ex.: `gateway-smoke.ts` em vez de `test-gateway.mjs`), para preservar a arquitetura; a correspondência está no relatório.

## 2026-11-27: Imagem de capa como coluna `Product.imageUrl`

Nova migration `product_image` com uma coluna opcional. Alternativa descartada: derivar o caminho do slug no template, o que esconderia um dado do produto fora do banco e quebraria com produtos sem imagem. As imagens ficam em `src/public/img/products` (WebP de 1200 px, ~80 KB cada; os originais em JPG tinham ~370 KB) e são servidas pelo próprio app.

## 2026-11-27: Busca com `contains` + `mode: "insensitive"` do Prisma

Gera um `ILIKE` parametrizado no PostgreSQL (sem risco de SQL injection). Para 4 produtos é mais que suficiente. Com um catálogo grande, o próximo passo seria busca textual (`tsvector` + índice GIN). O termo é limitado a 80 caracteres no Zod e no HTML.

## 2026-11-27: Layout inspirado em marketplaces, identidade própria

Pedido do Pedro: inspirar a interface no Mercado Livre sem copiar as cores. Peguei os padrões de layout (barra com busca, categorias, carrossel, faixa de benefícios, card com preço grande, caixa de compra fixa) e mantive o azul-marinho e o verde-água do logo. Não usei nenhum elemento visual, marca ou imagem do Mercado Livre.

## 2026-11-27: Fontes próprias servidas pelo app

Bricolage Grotesque (títulos e preços) e Plus Jakarta Sans (texto), em WOFF2 variável (~70 KB juntas), licença SIL OFL (arquivos de licença ao lado). São servidas pelo app em vez do Google Fonts: funciona offline e no Docker, não exige liberar outro domínio na CSP e não envia o IP do usuário a terceiros. `font-display: swap` e `preload` evitam texto invisível enquanto a fonte carrega.

## 2026-11-27: Carrossel com rolagem nativa + JavaScript opcional

A base é CSS (`overflow-x` + `scroll-snap`), que funciona sem JS e com o dedo no celular. O `carousel.js` só acrescenta as setas e a troca automática (pausada com mouse ou foco, desligada com `prefers-reduced-motion`). No desktop aparecem dois banners lado a lado, para o destaque não ocupar a primeira tela inteira.

## 2026-11-27: Prints gerados com puppeteer-core fora do projeto

O `--screenshot` do Edge sem janela captura antes de as imagens decodificarem. Para os prints do README usei o `puppeteer-core` (instalado só numa pasta temporária, não é dependência do projeto), que espera as imagens carregarem e permite largura de celular (390 px).

## 2026-11-27 · Decisões planejadas para contas e histórico

- **Sessão** A tabela `session` entra na migração Prisma para que a estrutura siga o histórico de migrações. `connect-pg-simple` usa essa tabela para guardar e expirar sessões.
- **CSRF** Formulários das páginas usam `csrf-csrf`, ligado ao identificador da sessão. A API com cookie exige `application/json` nos POSTs e mantém o acesso da mesma origem. O contrato prevê testes de conteúdo e renovação de sessão.
- **Pagamentos anteriores** Os registros legados ficam com `userId` nulo. A consulta autenticada exige propriedade e devolve 404 para esses registros.
- **Senha** O plano usa bcrypt com custo 12 e teto de 72 bytes. A escolha entre o pacote nativo e `bcryptjs` depende do teste na imagem `node:24-alpine`.
- **Limites** Login compartilha contagem de falhas por IP e e-mail normalizado entre página e API. A janela é de 15 minutos com cinco tentativas. Para cadastro, o plano adota cinco tentativas por IP na mesma janela. A compra segue com o limite existente de dez por minuto por IP.

Os contratos e a validação prevista estão no [plano da feature 002](../specs/002-contas-historico/plan.md).

## 2026-11-27 · Dependências escolhidas para a feature 002

O `bcrypt` nativo 6.0.0 foi instalado em um contêiner descartável `node:24-alpine` com Node 24.22.3 em Linux x64. O teste gerou um hash de custo 12, aceitou a senha correta e recusou uma senha diferente. A imagem usada tem digest `sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5`. O plano segue com o pacote nativo.

| Uso                         | Versão fixada              | Tipos fixados                    |
| --------------------------- | -------------------------- | -------------------------------- |
| Sessão HTTP                 | `express-session` 1.19.0   | `@types/express-session` 1.19.0  |
| Sessões no PostgreSQL       | `connect-pg-simple` 10.0.0 | `@types/connect-pg-simple` 7.0.3 |
| Hash de senha               | `bcrypt` 6.0.0             | `@types/bcrypt` 6.0.0            |
| Proteção dos formulários    | `csrf-csrf` 4.1.0          | Incluídos no pacote              |
| Leitura dos cookies do CSRF | `cookie-parser` 1.4.7      | `@types/cookie-parser` 1.4.10    |

O pacote de tipos do `connect-pg-simple` descreve `close()` como `void`, mas a chamada retorna uma promessa na versão instalada. O encerramento do servidor pode aguardar `Promise.resolve(store.close())`, que preserva o retorno assíncrono e é aceito pelo TypeScript. A composição do store foi validada com `conString` e sem criação automática de tabela.

As alternativas e o papel de cada dependência estão na [pesquisa da feature](../specs/002-contas-historico/research.md). A integração da sessão com o aplicativo e com o banco começa na fase seguinte.

## 2026-11-27 · Infraestrutura de sessão e migração da feature 002

- A migração do Prisma cria `users` e `session` e aplica a FK de `payments.user_id` em uma transação. O campo aceita `NULL` para preservar compras da 001. O banco rejeita referências a contas inexistentes e bloqueia a exclusão de uma conta com compras.
- O servidor monta um store PostgreSQL com `conString` e `createTableIfMissing: false`. O Express recebe o store por injeção. No desligamento, o servidor aguarda o fim das requisições e fecha o store junto com o Prisma.
- O cookie `vp.sid` usa `HttpOnly`, `SameSite=Lax` e `Secure` em produção. Uma sessão ativa renova seu prazo de sete dias por `rolling` no Express e `touch` no store. A visita anônima à vitrine não inicia uma sessão persistente.

## 2026-11-27 · Cadastro, login e saída

- HTML e API compartilham a validação e o serviço de contas. A restrição única do PostgreSQL decide qual cadastro simultâneo fica com o e-mail. O login compara com um hash fictício quando o e-mail é desconhecido e devolve o mesmo erro que em caso de senha incorreta.
- Cadastro e login salvam a sessão com um novo identificador. O token dos formulários é vinculado ao identificador vigente. A saída por POST destrói a sessão no PostgreSQL e expira o cookie. Os POSTs da API de conta exigem `application/json`.
- A aplicação compartilha o contador de login entre página e API. O acesso direto usa `TRUST_PROXY_HOPS=0` para que o limite por IP não dependa de cabeçalhos enviados pelo cliente. Em deploy com proxy HTTPS, informe o número de saltos confiáveis e use um proxy que sobrescreva os cabeçalhos encaminhados.

## 2026-11-28 · Compra autenticada e consulta por dono

- O `userId` é um argumento separado do input HTTP no `PaymentService`. Controllers obtêm a conta já validada de `res.locals.currentUser`; qualquer `userId` enviado no body é descartado pelo schema e não participa da decisão de propriedade.
- A consulta do detalhe combina `id` e `userId` no repositório. Pagamento inexistente, de outra conta ou legado com dono nulo recebe o mesmo 404, sem revelar a existência do registro.
- As guardas de sessão, JSON e CSRF vêm antes do limitador compartilhado de compra. Requisições que não podem chegar ao gateway recebem 401, 415 ou 403 sem consumir a cota. API e página ainda compartilham o mesmo contador depois dessas guardas.
- O polling trata 401 como encerramento da sessão, anuncia a recuperação numa região viva e oferece login com retorno ao pagamento. Ele não agenda outra consulta depois de 401 ou 404. Falha transitória de rede continua tentando no ciclo seguinte, e o limite de dez minutos ainda oferece recarga manual.

## 2026-11-28 · Histórico paginado e projeção de eventos

- O histórico usa página positiva, tamanho fixo de dez itens e ordenação `createdAt DESC, id DESC`. Consulta e contagem rodam na mesma transação do Prisma com o mesmo filtro `userId`, evitando total de outra conta ou diferença de escopo entre a lista e a contagem.
- Página além do fim é válida e retorna lista vazia com os totais reais. A interface oferece retorno para a última página disponível e para a vitrine; conta sem compras recebe um estado vazio próprio.
- O detalhe consulta eventos junto com o pagamento do dono. A ordenação usa data crescente, evento com `fromStatus` nulo primeiro no empate e `id ASC` como último desempate.
- O DTO de evento é uma projeção explícita de `fromStatus`, `toStatus`, `source` e `createdAt`. `payload`, identificadores internos do gateway e contato do comprador não saem do repositório nessa leitura.

## 2026-11-28 · Validação final isolada da feature 002

- A validação final roda em uma cópia descartável do checkout, sem copiar nem ler `.env`. Segredos e contas usados nos testes são fictícios. Isso impede que a suíte ou o navegador chamem serviços reais por engano.
- A compatibilidade de migração é comprovada em dois estados: banco vazio e banco com as migrations da 001, produto, pagamento sem dono e evento. O segundo cenário é inicializado pelo Compose e precisa preservar o pagamento legado com `user_id = NULL`.
- O navegador recebe um `PaymentGateway` simulado por injeção no `createApp`. Assim o fluxo visual cobre sessão, histórico e privacidade sem depender de token, rede externa ou comportamento instável do staging.
- As capturas oficiais usam JPEG, o formato produzido pelo navegador de validação, e ficam em `docs/img/` nas larguras de 1280 px e 375 px. Nenhuma biblioteca de navegador foi adicionada ao projeto.

## 2026-11-28 · Dependências da documentação navegável (feature 003)

- **Interface** `swagger-ui-express` 5.0.1 serve a referência da API dentro do próprio Express, em `/docs`. Os tipos vêm de `@types/swagger-ui-express` 4.1.8, só em desenvolvimento.
- **Contrato** `yaml` 2.9.1 lê `docs/openapi.yaml` uma vez na subida, para que a página e o arquivo publicado em `/openapi.yaml` saiam da mesma fonte. O pacote já estava na árvore como dependência do Vite; agora é dependência direta, com versão fixa.
- **Validação** Um teste descartável compilou os imports com TypeScript 6.0.3 e leu YAML em `node:24-alpine`. No Node 24 local, os dois pacotes carregaram como ESM, e lint, typecheck, build e os 260 testes passaram com as versões instaladas.
- **Alternativa sem dependência** Uma página HTML própria também atenderia à navegação, mas eu teria que manter um renderizador de operações e esquemas ao lado do contrato. Com o contrato em JSON, o `yaml` seria dispensável, mas o YAML é mais legível para revisar à mão.

## 2026-11-28 · Webhook, reconciliação e simulador (feature 003)

- **Idempotência no banco, não em memória.** `webhook_deliveries` tem um índice único parcial em `event_id` só para entregas autênticas e não duplicadas. A transação reserva a chave primeiro (INSERT), depois decide e aplica a transição e o evento. Uma cópia concorrente espera no índice, falha com P2002, a transação dela é desfeita e a tentativa é gravada como `IGNORED_DUPLICATE`. Consultar antes de gravar teria condição de corrida.
- **Índice parcial com o preview `partialIndexes` do Prisma 7.10.** Assim o `schema.prisma` descreve o índice (`where: raw(...)`) e o `migrate diff` não tenta apagá-lo. Alternativa: escrever o índice só no SQL da migration, o que faria uma futura `migrate dev` gerar um DROP. Se o preview mudar de sintaxe, o SQL versionado continua valendo.
- **Assinatura inválida não consome a chave.** Ela fica registrada (`signature_valid = false`, `REJECTED`) com a impressão dos bytes, sem ler o corpo, e fica fora do índice parcial. Uma entrega autêntica posterior com o mesmo `eventId` ainda é processada.
- **Notificação autêntica sempre responde 200.** Repetida, com referência desconhecida ou com transição impossível: reenviar não a tornaria válida. Só a assinatura inválida responde 401 (mensagem genérica) e o corpo assinado inválido responde 400.
- **Rota do webhook antes do `express.json()`.** `express.raw` só nessa rota, com limite de 32 KB. As outras rotas continuam sem guardar corpo bruto.
- **`x-signature` entra na redação do logger.** Não é o segredo, mas o `pino-http` registraria o cabeçalho em todo log de requisição.
- **Ações validam o estado antes do gateway.** Cancelar e simular conferem a máquina de estados primeiro, porque o staging aceita qualquer ação em qualquer estado. O status só muda se o gateway confirmar o status pedido; outra resposta vira erro interno sem alteração. Pagamento sem `gatewayPaymentId` responde 409 `payment_not_synced`, sem inventar identificador.
- **Mensagens de erro do gateway por contexto.** Na criação, "Não foi possível gerar a cobrança"; em ações sobre pagamento existente, `GatewayError.duringAction()` troca o texto por "Nada foi alterado". Código e status HTTP são os mesmos.
- **Limite de "Atualizar status" sem IP.** Chave conta + pagamento, 1 a cada 10 s, compartilhada entre API e página. Respostas 400, 401, 403, 404 e 415 não gastam a cota (`skipFailedRequests`), então um terceiro testando ids alheios recebe sempre 404 e não bloqueia o dono. Contador em memória, suficiente para uma instância.
- **Simulador ausente quando desligado.** Com `ENABLE_SIMULATOR=false`, as rotas da API e da página não são registradas (404 do roteador). Mais seguro do que uma rota que existe e confere a flag depois.
- **Avisos por lista fechada.** Depois de atualizar, cancelar ou simular, a página recebe `?aviso=<código>` e só códigos conhecidos viram texto. O aviso recebe o foco ao carregar, para o leitor de tela anunciar o resultado. O cancelamento usa `<details>` com confirmação, sem JavaScript.
- **Documentação em `/docs` antes da sessão.** Swagger UI servido pelo `swagger-ui-express` (sem CDN), com "Try it out" só para GET e sem validador online. O YAML fica em `docs/openapi.yaml`, copiado para `dist/docs/` no build; o `.dockerignore` libera só esse arquivo da pasta `docs/`. A CSP padrão do helmet já atende ao Swagger UI. Um teste compara as rotas documentadas com a lista de rotas registradas e confere que cada uma existe no app.
- **Corrida testada com `fetch` injetado.** O nock 15 trava com resposta montada por função (decisão de 27/11), então o teste de corrida do cancelamento usa um `fetch` falso que muda o status no banco antes de responder.

## 2026-11-28 · Capturas da feature 003 e `/docs` no celular

- **Capturas com o Edge headless via protocolo DevTools.** Um script Node sem dependências abre o Edge com `--remote-debugging-port`, injeta o cookie de uma sessão fictícia, define a largura (1280 px ou 375 px, escala 1) e chama `Page.captureScreenshot`. A captura do painel de navegador do app sai reduzida a 800 px, e o `--screenshot` do Edge não espera as imagens (decisão de 27/11). O `puppeteer-core` também resolveria, mas exigiria instalar um pacote.
- **`/docs` com meta viewport e `lang="pt-BR"`.** O HTML padrão do `swagger-ui-express` não tem `<meta name="viewport">` e declara inglês. O app gera o HTML uma vez com `generateHTML` e ajusta as duas coisas; `serveFiles` continua entregando CSS, JS e o init.
