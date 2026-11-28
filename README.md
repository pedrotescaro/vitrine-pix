<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/public/img/logo-dark.svg">
    <img src="src/public/img/logo.svg" alt="Vitrine Pix" width="460">
  </picture>
</p>

<p align="center">
  Loja de produtos digitais com checkout Pix integrado ao gateway <strong>Juntos Se Faz</strong> em ambiente de testes (staging).<br>
  Desafio técnico para Desenvolvedor(a) Full Stack Júnior (Node.js).
</p>

Para avaliar a entrega, siga a [execução com Docker](#com-docker) e o [roteiro do checkout](#roteiro-do-checkout).

## Sumário

- [Objetivo](#objetivo)
- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Como rodar localmente](#como-rodar-localmente)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Gateway escolhido](#gateway-escolhido)
- [Como funciona a integração](#como-funciona-a-integração)
- [Desenvolvimento orientado a especificação](#desenvolvimento-orientado-a-especificação)
- [Andamento](#andamento)
- [Uso de inteligência artificial](#uso-de-inteligência-artificial)
- [Decisões e próximos passos](#decisões-e-próximos-passos)

## Objetivo

Permitir que uma pessoa crie conta, escolha um produto digital (e-book, curso curto ou template), pague via Pix no ambiente de testes do gateway e acompanhe o status do pagamento em tempo real, com histórico de compras e linha do tempo de cada pagamento.

O domínio conversa com o produto real da empresa: uma plataforma de venda de produtos digitais com pagamentos e usuários.

## Funcionalidades

- [x] Catálogo de produtos e página de detalhe (Fase 3)
- [x] API de produtos e de pagamentos: criação no gateway, consulta e validação (Fase 2)
- [x] Checkout Pix: formulário com validação no navegador e no servidor, erros ao lado dos campos, proteção contra clique duplo (Fase 3)
- [x] Página de status com código Pix copiável e atualização automática a cada 5 s (Fase 3)
- [x] Limite de tentativas de compra por IP (rate limit) e página de erro amigável (Fase 3)
- [x] Vitrine com imagens dos produtos, carrossel de destaques, busca e categorias; página de produto com caixa de compra (melhoria da vitrine)
- [x] Validação real do gateway com relatório (`npm run gateway:smoke`, [docs/gateway/TEST_REPORT.md](docs/gateway/TEST_REPORT.md))
- [x] Cadastro, login e logout com sessão segura no PostgreSQL
- [x] "Minhas compras" paginado e linha do tempo de eventos de cada pagamento
- [x] Atualizar status (reconciliação com o gateway) e cancelamento de pagamento pendente
- [x] Webhook assinado (HMAC SHA-256) e idempotente, com auditoria de cada entrega
- [x] Modo demonstração: simular aprovação, recusa ou expiração (`ENABLE_SIMULATOR`)
- [x] API REST documentada em `/docs` (OpenAPI 3.1, Swagger UI servido localmente)

### Prints

| Vitrine                                                               | Produto e caixa de compra                                               |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Vitrine com carrossel, benefícios e produtos](docs/img/vitrine.png) | ![Página do produto com imagem e caixa de compra](docs/img/produto.png) |

| Status do pagamento (atualiza sozinho)                                            | Busca                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------- |
| ![Página de status com linha do tempo e código Pix](docs/img/status-pendente.png) | ![Resultado de busca](docs/img/busca.png) |

| Celular: vitrine                                    | Celular: produto                                                                  |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| ![Vitrine no celular](docs/img/celular-vitrine.png) | ![Produto no celular, com preço logo após a imagem](docs/img/celular-produto.png) |

| Entrar                                                    | Histórico de compras                                                    | Linha do tempo                                                        |
| --------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Página de entrada](docs/img/feature-002-login-1280.jpg) | ![Histórico paginado da conta](docs/img/feature-002-historico-1280.jpg) | ![Eventos do pagamento](docs/img/feature-002-linha-do-tempo-1280.jpg) |

| Celular: entrar                                           | Celular: histórico                                              | Celular: linha do tempo                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Entrada no celular](docs/img/feature-002-login-375.jpg) | ![Histórico no celular](docs/img/feature-002-historico-375.jpg) | ![Linha do tempo no celular](docs/img/feature-002-linha-do-tempo-375.jpg) |

| Ações do pagamento                                                              | Cancelar com confirmação                                               | Modo demonstração aplicado                                                      |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Atualizar, cancelar e modo demonstração](docs/img/feature-003-acoes-1280.jpg) | ![Confirmação de cancelamento](docs/img/feature-003-cancelar-1280.jpg) | ![Aprovação simulada na linha do tempo](docs/img/feature-003-simulado-1280.jpg) |

| Webhook refletido na página                                                                | Documentação da API (`/docs`)                                  |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| ![Aprovação recebida por webhook na linha do tempo](docs/img/feature-003-webhook-1280.jpg) | ![Swagger UI com as rotas](docs/img/feature-003-docs-1280.jpg) |

| Celular: ações                                          | Celular: cancelar                                                 | Celular: simulado                                              | Celular: webhook                                            | Celular: `/docs`                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| ![Ações no celular](docs/img/feature-003-acoes-375.jpg) | ![Cancelamento no celular](docs/img/feature-003-cancelar-375.jpg) | ![Simulação no celular](docs/img/feature-003-simulado-375.jpg) | ![Webhook no celular](docs/img/feature-003-webhook-375.jpg) | ![Documentação no celular](docs/img/feature-003-docs-375.jpg) |

As capturas da feature 003 usam uma conta e um gateway fictícios (servidor local com `createApp` e gateway em memória), sem token e sem staging.

## Tecnologias

| Camada       | Escolha                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------- |
| Runtime      | Node.js 24 LTS + TypeScript (strict)                                                      |
| Web          | Express 5, EJS (SSR), CSS próprio, JavaScript vanilla                                     |
| Interface    | fontes Bricolage Grotesque e Plus Jakarta Sans (SIL OFL, servidas pelo app), imagens WebP |
| Banco        | PostgreSQL 16 + Prisma                                                                    |
| Validação    | Zod (body, query, params e variáveis de ambiente)                                         |
| Autenticação | express-session + connect-pg-simple + bcrypt                                              |
| Segurança    | helmet, express-rate-limit, csrf-csrf, cookies httpOnly/sameSite                          |
| Integração   | fetch nativo com timeout (AbortController) e retry com backoff                            |
| Logs         | pino + pino-http com redação de segredos                                                  |
| Testes       | Vitest, Supertest, nock                                                                   |
| Infra        | Docker, Docker Compose, GitHub Actions                                                    |
| Processo     | GitHub Spec Kit v1.4.5                                                                    |

## Como rodar localmente

Pré-requisitos: **Docker** com Compose, ou **Node.js 24** + **PostgreSQL 16**.

### Com Docker

Na primeira execução, crie o arquivo de configuração local.

```bash
cp .env.example .env
```

Para gerar um Pix, obtenha seu token no [painel de staging da Juntos Se Faz](https://www.juntosefaz.com.br/gateway/conta) e preencha `JUNTOSEFAZ_TOKEN` no `.env` local. Você pode navegar pelo catálogo com o campo vazio.

```bash
docker compose up --build
```

O container da aplicação aplica as migrations, roda o seed (4 produtos) e sobe em http://localhost:3000. Confira em http://localhost:3000/health.

### Roteiro do checkout

1. Abra a vitrine, crie uma conta de teste com dados fictícios e escolha um produto.
2. Confirme o nome e o e-mail fictícios e clique em **Comprar agora com Pix**. A página mostra o status **Pendente** e o código Pix de teste.
3. Em **Modo demonstração**, clique em **Aprovar**. Confira o status **Aprovado** e o registro na linha do tempo.
4. Abra **Minhas compras** para consultar o pagamento no histórico. A referência da API fica em http://localhost:3000/docs.

### Sem Docker (desenvolvimento)

Use a mesma configuração de token descrita na [execução com Docker](#com-docker).

```bash
cp .env.example .env
docker compose up -d db   # ou use um PostgreSQL local e ajuste DATABASE_URL
npm install
npm run db:migrate        # cria as tabelas
npm run db:seed           # produtos de exemplo
npm run dev               # recarrega a cada alteração
```

### Scripts

| Script                                            | O que faz                                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                                     | servidor em modo desenvolvimento (tsx watch, logs coloridos)                                                                   |
| `npm run build` / `npm start`                     | compila para `dist/` e roda a versão compilada                                                                                 |
| `npm test`                                        | testes unitários + integração (precisa do banco: `docker compose up -d db`)                                                    |
| `npm run test:unit` / `npm run test:integration`  | só um dos grupos                                                                                                               |
| `npm run test:smoke`                              | chama o staging real (só com `JUNTOSEFAZ_TOKEN`; fora da CI)                                                                   |
| `npm run gateway:samples`                         | grava respostas reais do gateway em `docs/gateway/samples.md`                                                                  |
| `npm run gateway:smoke`                           | valida o gateway com ~40 requisições reais e atualiza `docs/gateway/TEST_REPORT.md` (sai com 1 se um teste obrigatório falhar) |
| `npm run lint` / `npm run format`                 | ESLint / Prettier                                                                                                              |
| `npm run typecheck`                               | checagem de tipos do TypeScript                                                                                                |
| `npm run db:migrate` / `npm run db:seed`          | migrations do Prisma / produtos de exemplo                                                                                     |
| `npm run webhook:send -- <id> <status> [eventId]` | assina e envia um webhook para a aplicação local (só `localhost`; nunca imprime o segredo)                                     |

## Variáveis de ambiente

Copie `.env.example` para `.env`. O `.env` nunca vai para o repositório.

| Variável                | Para quê                                                      |
| ----------------------- | ------------------------------------------------------------- |
| `NODE_ENV`              | `development`, `test` ou `production`                         |
| `PORT`                  | porta HTTP (padrão 3000)                                      |
| `TRUST_PROXY_HOPS`      | saltos de proxy confiável. Use `0` em acesso direto (padrão)  |
| `LOG_LEVEL`             | nível dos logs (padrão `info`)                                |
| `DATABASE_URL`          | conexão do PostgreSQL                                         |
| `DATABASE_URL_TEST`     | banco separado para os testes de integração                   |
| `SESSION_SECRET`        | assina o cookie de sessão; use uma string longa e aleatória   |
| `JUNTOSEFAZ_BASE_URL`   | URL base da API do gateway (staging)                          |
| `JUNTOSEFAZ_TOKEN`      | token de staging do gateway                                   |
| `JUNTOSEFAZ_TIMEOUT_MS` | tempo máximo de cada chamada ao gateway (padrão 8000)         |
| `WEBHOOK_SECRET`        | segredo do HMAC que assina os webhooks                        |
| `ENABLE_SIMULATOR`      | liga o modo demonstração (simular aprovação/recusa/expiração) |

## Gateway escolhido

> ⚠️ **Nunca confie no front-end.** O token do gateway fica só no servidor: não publique em repositórios nem em código que roda no navegador. E tudo o que chega do navegador (preço, status, ids) é tratado como não confiável e validado no back-end.

**Juntos Se Faz (staging).** Tem documentação pública, token de testes self-service e é o gateway da própria empresa. A Pagsmile fica como próximo passo: o código depende de uma interface `PaymentGateway`, então um segundo provedor entra como outro adapter, sem mexer nas regras de negócio.

Referência técnica completa em [docs/gateway/juntosefaz.md](docs/gateway/juntosefaz.md).

## Validação do gateway

O gateway foi validado com requisições reais ao staging (`npm run gateway:smoke`). Relatório completo, com respostas sanitizadas e análise, em [docs/gateway/TEST_REPORT.md](docs/gateway/TEST_REPORT.md).

Na revisão da entrega, o roteiro acima foi executado no navegador com uma conta fictícia. O staging gerou o Pix de teste e a aprovação simulada apareceu na linha do tempo e em **Minhas compras**.

| Verificação                                                 | Resultado                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Conectividade (`/health`, `/balance`)                       | ✅ Operacional                                                         |
| Autenticação Bearer (válido, ausente, inválido)             | ✅ Operacional                                                         |
| Criação de pagamento (201, todos os campos, status forçado) | ✅ Operacional                                                         |
| Geração de Pix                                              | ✅ Simulada (`SIMULATED_PIX_NOT_PAYABLE_...`)                          |
| Aprovação, cancelamento, reembolso e demais ações           | ✅ Simuladas                                                           |
| Erros 400, 401, 404, 413 e 422                              | ✅ Conforme a documentação (429, 500, 503 e timeout testados com mock) |
| Idempotência                                                | ⚠️ Ausente no gateway: mesmo `reference` gera ids diferentes           |
| Persistência de status                                      | ⚠️ Não persiste: aprovar e consultar devolve `pending`                 |
| Webhooks                                                    | ⚠️ Sem entrega nem assinatura documentadas                             |
| **Diagnóstico**                                             | **✅ Operacional: 33 de 33 testes reais passaram**                     |

O PostgreSQL guarda o estado da compra, e o back-end valida cada mudança. Em caso de timeout, o adapter encerra a tentativa sem repetir a criação.

## Como funciona a integração

1. O preço vem sempre do produto no banco, nunca do navegador.
2. O pagamento é gravado como `PENDING` **antes** de chamar o gateway. Seu UUID é enviado em `reference` para relacionar a requisição ao pagamento local. O staging pode devolver IDs diferentes em chamadas com a mesma referência.
3. O valor fica em centavos (inteiro) no banco e só vira decimal dentro do adapter do gateway (`3990` → `39.9`).
4. O gateway devolve o `pix_code`, que é exibido com botão de copiar.
5. Toda mudança de status passa pela nossa máquina de estados e gera um registro na linha do tempo (`PaymentEvent`) com a origem: `api`, `webhook`, `poll`, `manual` ou `simulator`.

**Limitações do staging e como foram tratadas:**

| O staging...                                               | Por isso o Vitrine Pix...                                                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| não persiste dados e devolve dados demonstrativos no `GET` | usa o próprio banco como fonte da verdade                                                                       |
| aceita qualquer transição de status                        | valida transições no back-end e responde 409 às inválidas                                                       |
| não entrega webhooks nem documenta assinatura              | define um contrato próprio (HMAC SHA-256 em `x-signature`) e traz um script que assina e envia um webhook local |
| gera Pix não pagável                                       | oferece um modo demonstração para ver o fluxo completo                                                          |

Detalhes e suposições em [docs/DECISIONS.md](docs/DECISIONS.md).

**Erros do gateway viram erros nossos**, sempre no formato `{ "error": { "code", "message", "details" } }`:

| Gateway                                                 | Vitrine Pix                | Tenta de novo?                                                          |
| ------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------- |
| 401, 404, 503, 5xx                                      | 502 `gateway_unavailable`  | 5xx sim (até 2 vezes, 300 ms e 900 ms)                                  |
| 422                                                     | 400 `invalid_amount`       | não                                                                     |
| 429                                                     | 503 `gateway_rate_limited` | sim                                                                     |
| sem resposta em 8 s                                     | 504 `gateway_timeout`      | **não**: o gateway pode ter criado a cobrança, repetir poderia duplicar |
| 400, 413, status desconhecido, resposta fora do formato | 500 `internal_error`       | não                                                                     |

Quando o gateway falha, o pagamento fica `FAILED` com o motivo e a resposta traz o `paymentId` para consulta.

## Páginas

Renderizadas no servidor com EJS (sem framework de front-end). Contratos em [checkout Pix](specs/001-checkout-pix/contracts/pages.md) e [contas e histórico](specs/002-contas-historico/contracts/pages.md).

| Rota                             | O que faz                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `GET /?q=`                       | vitrine pública; com `q`, busca por título ou descrição                                |
| `GET/POST /cadastro`             | cria a conta, renova o identificador da sessão e entra                                 |
| `GET/POST /entrar`               | autentica e preserva um retorno interno validado                                       |
| `POST /sair`                     | destrói a sessão e limpa o cookie                                                      |
| `GET /produtos/:slug`            | detalhe público; a compra exige conta e usa nome e e-mail editáveis                    |
| `POST /produtos/:slug/comprar`   | valida CSRF, usa a conta e o preço do servidor e redireciona para o status (303)       |
| `GET /minhas-compras`            | lista somente as compras da conta, dez por página                                      |
| `GET /pagamentos/:id`            | detalhe do dono, código Pix, polling, ações e linha do tempo; outra conta responde 404 |
| `POST /pagamentos/:id/atualizar` | consulta o gateway (1 vez a cada 10 s por conta e pagamento) e volta ao detalhe (303)  |
| `POST /pagamentos/:id/cancelar`  | cancela o pagamento pendente depois da confirmação na própria página                   |
| `POST /pagamentos/:id/simular`   | modo demonstração: aprova, recusa ou expira; só existe com `ENABLE_SIMULATOR=true`     |
| `GET /docs`                      | referência navegável da API (OpenAPI), sem sessão                                      |

Como o front-end funciona:

- **Mesma regra de negócio da API.** As páginas usam os mesmos services que a API (`ProductService`, `PaymentService`), então o comportamento é idêntico.
- **Layout inspirado em marketplaces (como o Mercado Livre), com cores próprias.** Barra superior com busca e categorias, carrossel de banners, faixa de benefícios, cards com o preço em destaque e "à vista no Pix", página de produto com imagem à esquerda e caixa de compra fixa à direita. No celular, a caixa de compra vem logo depois da imagem.
- **Tipografia com personalidade.** Bricolage Grotesque nos títulos e preços, Plus Jakarta Sans no texto. As duas são livres (SIL OFL), servidas pelo próprio app (sem depender de CDN) e pré-carregadas.
- **Imagens leves.** Banners dos produtos em WebP de 1200 px (cerca de 80 KB cada, eram 370 KB em JPG), com `width`/`height` para a página não "pular" e `loading="lazy"` fora da primeira dobra.
- **JavaScript mínimo, só onde ajuda.** Quatro arquivos pequenos em `src/public/js/`, sem biblioteca:
  - `checkout-form.js` desabilita o botão e mostra "Processando..." no envio;
  - `copy-pix.js` copia o código Pix, com feedback e alternativa quando o navegador não permite copiar;
  - `payment-status.js` faz o polling e recarrega a página quando o status muda;
  - `carousel.js` acrescenta as setas e a troca automática ao carrossel (pausa com mouse ou foco e respeita "reduzir movimento").
    Sem JavaScript, tudo continua funcionando: o carrossel rola com o dedo e a página de status só não se atualiza sozinha.
- **Post/Redirect/Get.** Depois do `POST` de compra o navegador é redirecionado (303) para a página de status, então recarregar a página não reenvia o formulário.
- **Acessibilidade.** Status com texto e cor, `label` em todos os campos, erros ligados ao campo (`aria-describedby`, `aria-invalid`), feedback anunciado por `aria-live`, foco visível, link "pular para o conteúdo" e área de toque de 44 px.
- **Responsivo.** Mobile first, com um breakpoint em 768 px.

## API

Base: `http://localhost:3000/api/v1`. Valores em centavos.

| Método | Rota                          | Sessão | O que faz                                                      |
| ------ | ----------------------------- | ------ | -------------------------------------------------------------- |
| GET    | `/health` (fora de `/api/v1`) | não    | saúde do app e do banco                                        |
| GET    | `/products`                   | não    | produtos ativos                                                |
| POST   | `/auth/register`              | não    | cria conta e inicia sessão                                     |
| POST   | `/auth/login`                 | não    | autentica e inicia sessão                                      |
| GET    | `/auth/me`                    | sim    | devolve `{ id, name, email }` da conta                         |
| POST   | `/auth/logout`                | sim    | encerra a sessão                                               |
| POST   | `/payments`                   | sim    | cria um pagamento para o produto, usando preço e dono do back  |
| GET    | `/payments?page=1`            | sim    | histórico da conta, dez itens por página                       |
| GET    | `/payments/:id`               | sim    | detalhe do dono e eventos públicos; terceiro recebe 404        |
| POST   | `/payments/:id/refresh`       | sim    | consulta o gateway e aplica o novo status se for permitido     |
| POST   | `/payments/:id/cancel`        | sim    | cancela o pagamento pendente; outro status responde 409        |
| POST   | `/dev/payments/:id/simulate`  | sim    | modo demonstração (`APPROVED`, `DECLINED` ou `EXPIRED`)        |
| POST   | `/webhooks/juntosefaz`        | não    | notificação do gateway, autenticada por `x-signature` (HMAC)   |
| GET    | `/docs` e `/openapi.yaml`     | não    | documentação navegável e documento OpenAPI (fora de `/api/v1`) |

**Documentação completa:** com o app rodando, abra [http://localhost:3000/docs](http://localhost:3000/docs). A página lista todas as rotas (API, páginas, webhook e infraestrutura) com entradas, respostas, erros e exemplos fictícios. O "Try it out" funciona só para consultas (GET), para a documentação nunca criar, cancelar ou simular um pagamento por clique.

```bash
# Produtos
curl http://localhost:3000/api/v1/products

# As rotas abaixo exigem o cookie de uma sessão criada por cadastro ou login.
curl -b cookies.txt http://localhost:3000/api/v1/auth/me
curl -b cookies.txt "http://localhost:3000/api/v1/payments?page=1"
curl -b cookies.txt http://localhost:3000/api/v1/payments/<paymentId>
```

Resposta de um pagamento:

```json
{
  "id": "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf",
  "status": "PENDING",
  "amountCents": 3990,
  "currency": "BRL",
  "method": "pix",
  "pixCode": "SIMULATED_PIX_NOT_PAYABLE_payments_9dca97b89728dd98",
  "failureReason": null,
  "product": { "slug": "ebook-node-do-zero", "title": "E-book Node.js do Zero" },
  "isSettled": false,
  "createdAt": "2026-11-27T23:45:29.686Z",
  "updatedAt": "2026-11-27T23:45:30.555Z",
  "events": [
    {
      "fromStatus": null,
      "toStatus": "PENDING",
      "source": "API",
      "createdAt": "2026-11-27T23:45:29.686Z"
    }
  ]
}
```

### Webhook, atualizar status, cancelar e simular

- **Webhook assinado.** O gateway não documenta webhook, então o projeto define o contrato: `x-signature` é o HMAC SHA-256 (hexadecimal) dos bytes brutos do corpo, com `WEBHOOK_SECRET`. A rota lê o corpo cru antes do parser JSON, compara a assinatura em tempo constante e só então confia no conteúdo.
- **Idempotente.** A chave é o `eventId` ou, sem ele, o SHA-256 do corpo. Um índice único parcial no PostgreSQL garante que só a primeira entrega autêntica aplique a mudança, mesmo com duas cópias chegando ao mesmo tempo. Cada tentativa vira uma linha em `webhook_deliveries` (`PROCESSED`, `IGNORED_DUPLICATE`, `IGNORED_INVALID_TRANSITION` ou `REJECTED`), sem guardar assinatura, segredo nem corpo.
- **Atualizar status** consulta o gateway e só aplica uma transição permitida (evento `POLL`). Mesmo status é sucesso sem evento. Limite de uma consulta a cada 10 s por conta e pagamento, compartilhado entre API e página.
- **Cancelar** valida `PENDING` antes de chamar o gateway (evento `MANUAL`); outro status responde 409.
- **Modo demonstração** (`ENABLE_SIMULATOR=true`) aprova, recusa ou expira um pagamento pendente do dono (evento `SIMULATOR`). Com a flag desligada, as rotas nem são registradas.

Demonstração local do webhook (com o app rodando e um pagamento seu):

```bash
npm run webhook:send -- <paymentId> approved evt_demo_001   # {"received":true,"status":"processed"}
npm run webhook:send -- <paymentId> approved evt_demo_001   # {"received":true,"status":"ignored_duplicate"}
```

`isSettled` fica `true` quando o comprador já tem uma resposta (qualquer status diferente de `PENDING`); é o sinal para a página de status parar de consultar. Contratos completos em [checkout Pix](specs/001-checkout-pix/contracts/http-api.md), [contas e histórico](specs/002-contas-historico/contracts/http-api.md) e [webhook e reconciliação](specs/003-webhook-reconciliacao/contracts/http-api.md).

## Segurança

**Regra número um: nunca confie no front-end.** Tudo o que roda no navegador pode ser lido e alterado por quem está usando. Por isso:

- **O token do gateway nunca sai do servidor.** Ele fica no `.env` (fora do git), é lido só pelo adapter do gateway e não aparece em páginas, respostas da API, logs nem commits. O próprio painel da Juntos Se Faz avisa: não publique o token em repositórios ou aplicações front-end.
- **O preço vem sempre do banco.** Se o navegador mandar `amount` ou `amountCents`, o valor é descartado.
- **Toda entrada é validada no servidor** com Zod (body, params, query e variáveis de ambiente). A validação do HTML (`required`, `type="email"`) é só conforto para o usuário, não proteção.
- **O status de um pagamento só muda pelo back-end**, passando pela máquina de estados.
- **Erros não vazam detalhes internos:** sem stack trace, sem mensagem crua do gateway e sem token.
- **Cabeçalhos de segurança** com helmet, e logs com redação de `authorization`, `cookie`, token, senha e e-mail.
- **Content Security Policy:** o navegador só executa scripts e CSS do próprio site. Por isso não há `<script>` nem estilo inline nas páginas.
- **Sem XSS nas páginas:** todo dado é escrito com a tag de saída escapada do EJS, que troca `<` e `>` por entidades. Um teste envia `<script>` no nome e confere que a página devolve o texto escapado.
- **Rate limit da compra:** 10 tentativas por minuto por IP, somando a API e o formulário. Protege a cota do gateway (120 req/min para o servidor inteiro) contra abuso.
- **Sessão persistente:** o navegador recebe somente o identificador assinado em cookie `HttpOnly` e `SameSite=Lax`; os dados da sessão ficam no PostgreSQL e o identificador é renovado ao entrar.
- **Senha:** bcrypt com custo 12, limite de 72 bytes e comparação com hash fictício para não revelar se um e-mail existe.
- **CSRF e tipo de conteúdo:** formulários usam token ligado à sessão; POSTs da API com cookie exigem `application/json`.
- **Controle por dono:** criação usa o usuário da sessão. Histórico, detalhe e contagem filtram pelo mesmo `userId`; pagamento inexistente, legado ou de outra conta recebe o mesmo 404.

## Desenvolvimento orientado a especificação

O projeto segue o [GitHub Spec Kit](https://github.com/github/spec-kit) v1.4.5. Nenhuma feature é implementada sem especificação, plano e lista de tarefas revisados.

```
Issue → Specify → Clarify → Plan → Tasks → Implement → Analyze/Checklist → PR
```

| Documento                                                    | O que tem                                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| [docs/SPEC.md](docs/SPEC.md)                                 | visão geral, requisitos do desafio, arquitetura, modelo de dados, API e plano por fases        |
| [docs/speckit/constitution.md](docs/speckit/constitution.md) | princípios que toda feature respeita (aplicada em `.specify/memory/`)                          |
| [docs/speckit/features/](docs/speckit/features)              | entrada de cada feature: 001 checkout Pix, 002 contas e histórico, 003 webhook e reconciliação |
| [docs/gateway/](docs/gateway)                                | referência do gateway e respostas reais do staging                                             |
| [docs/DECISIONS.md](docs/DECISIONS.md)                       | decisões e suposições, com motivo e alternativa                                                |
| [SPEC_KIT.md](SPEC_KIT.md) e [AGENTS.md](AGENTS.md)          | como usar o Spec Kit e regras para agentes de código                                           |

Para reinstalar o Spec Kit numa máquina nova (requer `git` e `uv`): `npm run speckit:setup`.

Na feature 002, consulte a [especificação](specs/002-contas-historico/spec.md), o [plano](specs/002-contas-historico/plan.md) e as [tarefas](specs/002-contas-historico/tasks.md).

## Andamento

| Data       | Etapa                | O que foi feito                                                                                                                                                                                                                                                                            |
| ---------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 27/11/2026 | Análise              | Leitura do enunciado, da vaga e da documentação do gateway. Escolha do gateway e da stack.                                                                                                                                                                                                 |
| 27/11/2026 | Especificação        | `docs/SPEC.md` v2, constituição, entradas das features 001 a 003, referência do gateway e registro de decisões.                                                                                                                                                                            |
| 27/11/2026 | Ferramentas          | Instalação do `uv` e do Spec Kit v1.4.5 (Codex como integração padrão, Claude Code em paralelo, extensão git) e aplicação da constituição.                                                                                                                                                 |
| 27/11/2026 | Identidade visual    | Logo e ícone em SVG (`src/public/img/`), com versão para fundo escuro.                                                                                                                                                                                                                     |
| 27/11/2026 | Repositório          | Repositório criado no GitHub com o primeiro commit.                                                                                                                                                                                                                                        |
| 27/11/2026 | Fase 1, base         | Feature 001 especificada no Spec Kit (spec, plano, pesquisa, modelo de dados, contratos, tarefas). TypeScript + Express 5, configuração validada com Zod, logs com pino, tratamento de erros único, `/health`, Prisma 7 com migration e seed, Docker multi-stage, Compose, CI e 19 testes. |
| 27/11/2026 | Fase 0, gateway      | Token de staging e script `npm run gateway:samples`, que grava as respostas reais em `docs/gateway/samples.md`. Descoberta: ao contrário dos exemplos da documentação, o `id` real muda a cada criação.                                                                                    |
| 27/11/2026 | Fase 2, pagamentos   | Adapter da Juntos Se Faz (timeout, retry com backoff, tradução de status e erros), máquina de estados, API de produtos e de pagamentos, testes de integração com banco real e gateway simulado, Postgres na CI e smoke test contra o staging. 160 testes.                                  |
| 27/11/2026 | Fase 3, páginas      | Vitrine, detalhe e checkout em EJS, página de status com Pix copiável e atualização automática, página de erro HTML, rate limit da compra, CSS responsivo e acessível, prints. 194 testes. Feature 001 completa (56 de 56 tarefas).                                                        |
| 27/11/2026 | Validação do gateway | `npm run gateway:smoke`: 33 testes reais no staging (todos passaram), investigação de idempotência, persistência, filtro por `reference`, transições contraditórias e webhooks; relatório em `docs/gateway/TEST_REPORT.md`; teste de falha de conexão no adapter.                          |
| 27/11/2026 | Melhoria da vitrine  | Layout inspirado em marketplaces, imagens dos produtos (campo `imageUrl` + migration), busca, carrossel, fontes próprias, linha do tempo no status, prints de desktop e celular. 201 testes.                                                                                               |
| 27/11/2026 | Plano da feature 002 | Especificação, plano, contratos e tarefas para contas de usuário, sessão, CSRF e “Minhas compras”. Codex selecionado como padrão no Spec Kit.                                                                                                                                              |
| 28/11/2026 | Feature 002 completa | Cadastro, login, logout, sessão no PostgreSQL, CSRF, compra autenticada, histórico paginado e linha do tempo. 260 testes; Compose validado em banco vazio e com compra legada; navegador em 1280 px e 375 px.                                                                              |
| 28/11/2026 | Feature 003          | Webhook assinado e idempotente com auditoria (`webhook_deliveries`), atualizar status, cancelamento, modo demonstração e documentação OpenAPI em `/docs`. 423 testes; migration validada pelo Compose em banco novo e em base da 002; navegador em 1280 px e 375 px com gateway simulado.  |

## Uso de inteligência artificial

O desafio permite IA e pede que o uso seja explicado aqui. Registro detalhado por sessão em [docs/AI_USAGE.md](docs/AI_USAGE.md).

**Ferramentas usadas** Claude (chat), Claude Code, Codex e GitHub Spec Kit.

**Etapas e o que foi feito com ajuda de IA até agora:**

- **Análise:** leitura e resumo do enunciado, da página da vaga e da documentação do gateway.
- **Especificação:** rascunho da `docs/SPEC.md`, da constituição, das entradas das features, da referência do gateway e das decisões. A IA também apontou inconsistências da documentação do staging (ids repetidos, `GET` demonstrativo, webhooks sem entrega) que mudaram o modelo de dados.
- **Ferramentas:** instalação do `uv` e do Spec Kit e conferência da configuração gerada.
- **Identidade visual:** o Claude Code redesenhou em SVG a imagem do logo que eu forneci (ícone e versão para fundo escuro).
- **Fase 0 (gateway):** o Claude Code escreveu `scripts/gateway-samples.ts`, que chama o staging com o meu token (lido do `.env`, nunca impresso) e grava as respostas reais. Eu criei a conta e gerei o token.
- **Validação do gateway:** o Claude Code escreveu `scripts/gateway-smoke.ts` e rodou as requisições reais (com o meu token, lido do `.env` e nunca impresso). A análise do `TEST_REPORT.md` foi escrita a partir dos resultados.
- **Melhoria da vitrine:** eu forneci as imagens dos produtos e pedi o layout inspirado no Mercado Livre. O Claude Code converteu as imagens para WebP, criou o campo `imageUrl` (migration), a busca (com testes antes), os novos templates, o CSS e o carrossel, e conferiu no navegador em desktop e celular.
- **Fase 3 (páginas):** testes das páginas escritos primeiro e vistos falhando; depois templates EJS, CSS, os três scripts do navegador, a página de erro HTML no `errorHandler` e o rate limit, feitos pelo Claude Code. Conferi no navegador (desktop e celular) a compra completa com o gateway real, o botão copiar, a atualização automática e o clique duplo.
- **Fase 2 (pagamentos):** testes escritos primeiro e vistos falhando; depois adapter do gateway, máquina de estados, módulos de produtos e pagamentos, testes de integração e CI com Postgres, feitos pelo Claude Code seguindo `tasks.md`.
- **Fase 1 (base):** geração da spec, do plano e das tarefas da feature 001 com o Spec Kit; código da base (config, logger, erros, `/health`, Prisma, Docker, CI) e testes, feitos pelo Claude Code seguindo `tasks.md`.
- **Feature 002 (contas e histórico):** o Codex implementou a migração aditiva, sessão no PostgreSQL, bcrypt, cadastro, login, logout, CSRF, limites, compra associada à conta, histórico paginado e linha do tempo. Os testes de cada história foram escritos e vistos falhando antes do código correspondente.
- **Validação da feature 002:** o Codex executou lint, Prettier, TypeScript, build, 260 testes, migração pelo Compose em banco vazio e em banco com compra legada, além do fluxo em navegador com duas contas, teclado e larguras de 1280 px e 375 px. As capturas acima usam somente dados fictícios e gateway simulado.
- **Feature 003 (webhook e reconciliação):** o Claude Code implementou a tabela de auditoria com índice único parcial, a verificação HMAC sobre os bytes brutos, a idempotência resolvida pelo PostgreSQL, as ações de atualizar, cancelar e simular (API e páginas), o limite de verificação e a documentação OpenAPI. Os testes de cada fase foram escritos e vistos falhando antes do código.
- **Revisão da entrega:** o Codex comparou este README com o enunciado oficial, revisou as instruções e conferiu o checkout no navegador com uma conta fictícia no staging.

**Finalidade:** organizar o trabalho antes de escrever código e ganhar tempo em texto e configuração, num prazo de 3 dias úteis.

**Como revisei e testei:** li e ajustei cada documento; conferi as afirmações sobre o gateway contra a documentação oficial e confirmei com chamadas reais na Fase 0 (`docs/gateway/samples.md`); verifiquei a configuração do Spec Kit e a constituição; conferi o SVG renderizado; acompanhei as falhas esperadas dos testes antes das implementações. A feature 002 terminou com 260 testes aprovados, qualidade e build verdes, migrations conferidas em dois estados de banco e fluxo visual revisado em desktop e celular. O histórico detalhado está em [docs/AI_USAGE.md](docs/AI_USAGE.md).

## Decisões e próximos passos

Principais decisões em [docs/DECISIONS.md](docs/DECISIONS.md). Próximos passos depois da entrega:

- Integrar a Pagsmile como segundo adapter de `PaymentGateway`.
- Deploy na AWS (EC2 com Docker Compose; depois RDS para o banco).
- Painel administrativo e programa de afiliados, como no produto real.
