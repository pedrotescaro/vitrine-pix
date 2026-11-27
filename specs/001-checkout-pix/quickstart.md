# Quickstart: validar a feature 001

## Pré-requisitos

- Docker com Compose **ou** Node 24 + PostgreSQL 16
- Token de staging da Juntos Se Faz (opcional para navegar; obrigatório para gerar Pix)

## Com Docker (um comando)

```bash
cp .env.example .env        # preencha JUNTOSEFAZ_TOKEN
docker compose up --build
```

Esperado: `db` saudável; `app` aplica as migrations, roda o seed e loga `servidor ouvindo` na porta 3000.

## Sem Docker

```bash
cp .env.example .env
docker compose up -d db     # ou um Postgres local
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

## Cenários de validação

| #   | Passo                                                | Resultado esperado                         | Fase |
| --- | ---------------------------------------------------- | ------------------------------------------ | ---- |
| 1   | `curl -i localhost:3000/health`                      | 200 e `"database":"ok"`                    | 1    |
| 2   | `docker compose stop db` e repetir o passo 1         | 503 e `"database":"down"`                  | 1    |
| 3   | `curl -i localhost:3000/nao-existe`                  | 404 no formato padrão de erro              | 1    |
| 4   | Subir sem `DATABASE_URL`                             | o processo sai dizendo qual variável falta | 1    |
| 5   | `curl localhost:3000/api/v1/products`                | 4 produtos ativos                          | 2    |
| 6   | `POST /api/v1/payments` com `amountCents: 1` no body | o pagamento sai com o preço do produto     | 2    |
| 7   | `POST /api/v1/payments` com e-mail inválido          | 400 `validation_error` com `details`       | 2    |
| 8   | Abrir `/`, escolher um produto, comprar              | página de status com Pix e "Pendente"      | 3    |
| 9   | Duplo clique em "Comprar"                            | um único pagamento                         | 3    |

## Qualidade

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```
