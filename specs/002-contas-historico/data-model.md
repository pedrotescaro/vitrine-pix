# Modelo de dados · Contas e histórico de compras

## User (`users`)

| Campo               | Tipo e regra                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `User.id`           | UUID, chave primária, gerado no servidor.                                                          |
| `User.name`         | Texto obrigatório, 2 a 100 caracteres após remover espaços nas pontas.                             |
| `User.email`        | Texto obrigatório, até 254 caracteres, normalizado em minúsculas antes de buscar ou gravar. Único. |
| `User.passwordHash` | Texto obrigatório com hash bcrypt. Excluído dos DTOs e logs.                                       |
| `User.createdAt`    | Data e hora com fuso, padrão do banco `now()`, em linha com as tabelas atuais.                     |

A restrição única do banco também trata dois cadastros simultâneos com o mesmo e-mail normalizado. A API converte esse conflito em `email_taken`.

## Session (`session`)

| Campo            | Tipo e regra                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Session.sid`    | PostgreSQL `varchar`, chave primária, gerado pelo middleware de sessão.                                           |
| `Session.sess`   | PostgreSQL `json` (`Json @db.Json` no Prisma). Conteúdo gerenciado pelo store, com `userId` após autenticação.    |
| `Session.expire` | PostgreSQL `timestamp(6)` (`@db.Timestamp(6)`), índice `IDX_session_expire`. Renovado quando a sessão está ativa. |

A sessão anônima dos formulários guarda o marcador de inicialização CSRF. A regeneração o descarta junto com o identificador anterior. O Prisma controla o esquema e `connect-pg-simple` controla os registros.

## Payment (`payments`)

| Campo                 | Tipo e regra                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Payment.userId`      | UUID opcional para compatibilidade, chave estrangeira para `User.id`, `onDelete: Restrict`; índice já existe. |
| `Payment.amountCents` | Inteiro copiado do preço do produto no momento da compra, conforme a 001.                                     |
| `Payment.createdAt`   | Data usada pelo histórico, com `id` como desempate.                                                           |

Toda compra nova incorpora `userId` de sessão. A migração preserva `NULL` em pagamentos legados. Para cadeias de integração que precisam de estado anterior, o teste da migração deve criar dados pela versão já instalada da 001 antes de aplicar a migração da 002.

## PaymentEvent (`payment_events`)

A leitura do detalhe usa `PaymentEvent.fromStatus`, `PaymentEvent.toStatus`, `PaymentEvent.source` e `PaymentEvent.createdAt`. Ordena por data crescente. No empate, o evento com `fromStatus` nulo vem primeiro e depois se desempata por `id ASC`. A apresentação rotula esse evento inicial como “Criação”. A tabela e seu enum continuam com a estrutura da 001.
