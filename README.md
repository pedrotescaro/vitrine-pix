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

> **Status: em desenvolvimento.** Fase 1 (base) concluída: servidor, configuração, logs, tratamento de erros, `/health`, banco com seed, Docker e CI. Pagamentos entram na Fase 2. As seções marcadas com _(a preencher)_ são completadas na entrega. Andamento detalhado em [Andamento](#andamento).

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
- [Aplicação hospedada](#aplicação-hospedada)
- [Decisões e próximos passos](#decisões-e-próximos-passos)

## Objetivo

Permitir que uma pessoa crie conta, escolha um produto digital (e-book, curso curto ou template), pague via Pix no ambiente de testes do gateway e acompanhe o status do pagamento em tempo real, com histórico de compras e linha do tempo de cada pagamento.

O domínio conversa com o produto real da empresa: uma plataforma de venda de produtos digitais com pagamentos e usuários.

## Funcionalidades

Planejadas (marcadas conforme forem entregues):

- [ ] Catálogo de produtos e página de detalhe
- [ ] Checkout Pix: formulário, validação, criação do pagamento no gateway
- [ ] Página de status com código Pix copiável e atualização automática a cada 5 s
- [ ] Cadastro, login e logout com sessão segura
- [ ] "Minhas compras" com linha do tempo de eventos de cada pagamento
- [ ] Atualizar status (reconciliação com o gateway) e cancelamento de pagamento pendente
- [ ] Webhook assinado (HMAC SHA-256) e idempotente
- [ ] Modo demonstração: simular aprovação, recusa ou expiração
- [ ] API REST documentada em `/docs` (OpenAPI)

Prints e GIF _(a preencher)_.

## Tecnologias

| Camada       | Escolha                                                          |
| ------------ | ---------------------------------------------------------------- |
| Runtime      | Node.js 24 LTS + TypeScript (strict)                             |
| Web          | Express 5, EJS (SSR), CSS próprio, JavaScript vanilla            |
| Banco        | PostgreSQL 16 + Prisma                                           |
| Validação    | Zod (body, query, params e variáveis de ambiente)                |
| Autenticação | express-session + connect-pg-simple + bcrypt                     |
| Segurança    | helmet, express-rate-limit, csrf-csrf, cookies httpOnly/sameSite |
| Integração   | fetch nativo com timeout (AbortController) e retry com backoff   |
| Logs         | pino + pino-http com redação de segredos                         |
| Testes       | Vitest, Supertest, nock                                          |
| Infra        | Docker, Docker Compose, GitHub Actions                           |
| Processo     | GitHub Spec Kit v1.4.5                                           |

## Como rodar localmente

Pré-requisitos: **Docker** com Compose, ou **Node.js 24** + **PostgreSQL 16**.

### Com Docker (um comando)

```bash
cp .env.example .env      # opcional: preencha JUNTOSEFAZ_TOKEN para gerar Pix
docker compose up --build
```

O container da aplicação aplica as migrations, roda o seed (4 produtos) e sobe em http://localhost:3000. Confira em http://localhost:3000/health.

### Sem Docker (desenvolvimento)

```bash
cp .env.example .env
docker compose up -d db   # ou use um PostgreSQL local e ajuste DATABASE_URL
npm install
npm run db:migrate        # cria as tabelas
npm run db:seed           # produtos de exemplo
npm run dev               # recarrega a cada alteração
```

### Scripts

| Script                                   | O que faz                                                    |
| ---------------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                            | servidor em modo desenvolvimento (tsx watch, logs coloridos) |
| `npm run build` / `npm start`            | compila para `dist/` e roda a versão compilada               |
| `npm test`                               | testes (Vitest)                                              |
| `npm run lint` / `npm run format`        | ESLint / Prettier                                            |
| `npm run typecheck`                      | checagem de tipos do TypeScript                              |
| `npm run db:migrate` / `npm run db:seed` | migrations do Prisma / produtos de exemplo                   |

## Variáveis de ambiente

Copie `.env.example` para `.env`. O `.env` nunca vai para o repositório.

| Variável                | Para quê                                                      |
| ----------------------- | ------------------------------------------------------------- |
| `NODE_ENV`              | `development`, `test` ou `production`                         |
| `PORT`                  | porta HTTP (padrão 3000)                                      |
| `DATABASE_URL`          | conexão do PostgreSQL                                         |
| `DATABASE_URL_TEST`     | banco separado para os testes de integração                   |
| `SESSION_SECRET`        | assina o cookie de sessão; use uma string longa e aleatória   |
| `JUNTOSEFAZ_BASE_URL`   | URL base da API do gateway (staging)                          |
| `JUNTOSEFAZ_TOKEN`      | token de staging do gateway                                   |
| `JUNTOSEFAZ_TIMEOUT_MS` | tempo máximo de cada chamada ao gateway (padrão 8000)         |
| `WEBHOOK_SECRET`        | segredo do HMAC que assina os webhooks                        |
| `ENABLE_SIMULATOR`      | liga o modo demonstração (simular aprovação/recusa/expiração) |

## Gateway escolhido

**Juntos Se Faz (staging).** Tem documentação pública, token de testes self-service e é o gateway da própria empresa. A Pagsmile fica como próximo passo: o código depende de uma interface `PaymentGateway`, então um segundo provedor entra como outro adapter, sem mexer nas regras de negócio.

Referência técnica completa em [docs/gateway/juntosefaz.md](docs/gateway/juntosefaz.md).

## Como funciona a integração

1. O preço vem sempre do produto no banco, nunca do navegador.
2. O pagamento é gravado como `PENDING` **antes** de chamar o gateway. O id dele (UUID) vai como `reference`, o que evita cobrança duplicada.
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

## Andamento

| Data       | Etapa             | O que foi feito                                                                                                                                                                                                                              |
| ---------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 27/11/2026 | Análise           | Leitura do enunciado, da vaga e da documentação do gateway. Escolha do gateway e da stack.                                                                                                                                                   |
| 27/11/2026 | Especificação     | `docs/SPEC.md` v2, constituição, entradas das features 001 a 003, referência do gateway e registro de decisões. Pontos do staging que mudam o design documentados (ids repetidos nos exemplos, `GET` demonstrativo, webhooks não entregues). |
| 27/11/2026 | Ferramentas       | Instalação do `uv` e do Spec Kit v1.4.5 (Codex como integração padrão, Claude Code em paralelo, extensão git) e aplicação da constituição.                                                                                                   |
| 27/11/2026 | Identidade visual | Logo e ícone em SVG (`src/public/img/`), com versão para fundo escuro.                                                                                                                                                                       |
| 27/11/2026 | Repositório       | Repositório privado criado no GitHub com o primeiro commit.                                                                                                                                                                                  |
| _próximo_  | Fase 0            | Token de staging e respostas reais em `docs/gateway/samples.md`.                                                                                                                                                                             |
| _próximo_  | Fase 1            | Base: TypeScript, Express, Zod, pino, Prisma, Docker Compose, CI.                                                                                                                                                                            |

## Uso de inteligência artificial

O desafio permite IA e pede que o uso seja explicado aqui. Registro detalhado por sessão em [docs/AI_USAGE.md](docs/AI_USAGE.md).

**Ferramentas:** Claude (chat), Claude Code e GitHub Spec Kit (que gera templates e comandos para agentes). O Codex CLI está instalado como integração do Spec Kit, mas ainda não foi usado.

**Etapas e o que foi feito com ajuda de IA até agora:**

- **Análise:** leitura e resumo do enunciado, da página da vaga e da documentação do gateway.
- **Especificação:** rascunho da `docs/SPEC.md`, da constituição, das entradas das features, da referência do gateway e das decisões. A IA também apontou inconsistências da documentação do staging (ids repetidos, `GET` demonstrativo, webhooks sem entrega) que mudaram o modelo de dados.
- **Ferramentas:** instalação do `uv` e do Spec Kit e conferência da configuração gerada.
- **Identidade visual:** o Claude Code redesenhou em SVG a imagem do logo que eu forneci (ícone e versão para fundo escuro). _(Se a imagem original também foi feita com IA, informar aqui qual ferramenta.)_
- **Fase 1 (base):** geração da spec, do plano e das tarefas da feature 001 com o Spec Kit; código da base (config, logger, erros, `/health`, Prisma, Docker, CI) e testes, feitos pelo Claude Code seguindo `tasks.md`.
- **Documentação:** este README.

**Finalidade:** organizar o trabalho antes de escrever código e ganhar tempo em texto e configuração, num prazo de 3 dias úteis.

**Como revisei e testei:** li e ajustei cada documento; conferi as afirmações sobre o gateway contra a documentação oficial (e vou confirmar com chamadas reais na Fase 0); verifiquei `.specify/integration.json` e a constituição depois da instalação; conferi o SVG renderizado em fundo claro e escuro. Nas fases de código, regras de pagamento terão testes escritos antes da implementação, e nada entra sem que eu consiga explicar.

## Aplicação hospedada

_(a preencher)_

## Decisões e próximos passos

Principais decisões em [docs/DECISIONS.md](docs/DECISIONS.md). Próximos passos depois da entrega:

- Integrar a Pagsmile como segundo adapter de `PaymentGateway`.
- Deploy na AWS (EC2 com Docker Compose; depois RDS para o banco).
- Painel administrativo e programa de afiliados, como no produto real.
