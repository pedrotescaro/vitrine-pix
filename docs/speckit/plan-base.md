# Base técnica para todo `$speckit-plan` / `/speckit-plan`

Cole este bloco junto com a seção "Plan" da feature.

```
Stack fixa (constituição, princípio VI):
- Node.js 24 LTS + TypeScript (strict), ESM
- Express 5 com EJS para as páginas (SSR) e rotas JSON em /api/v1
- PostgreSQL 16 + Prisma (migrations versionadas, seed)
- Zod para validar body, params, query e process.env no boot
- express-session + connect-pg-simple + bcrypt para autenticação
- helmet, express-rate-limit, csrf-csrf
- pino + pino-http com redact de authorization, cookie e segredos
- fetch nativo com AbortController (timeout) e retry com backoff para 429/5xx
- Vitest + Supertest + nock; banco de teste separado
- ESLint + Prettier
- Dockerfile multi-stage + docker-compose.yml (app + db)
- GitHub Actions: lint, typecheck, testes com serviço Postgres

Arquitetura: módulos por domínio (routes -> controller -> service -> repository).
O service depende da interface PaymentGateway (src/gateways/payment-gateway.ts).
JuntosSeFazGateway é o adapter. Erros do provedor viram erros de domínio no adapter.

Gateway: seguir docs/gateway/juntosefaz.md. O staging não persiste e não valida
transições, então o nosso banco é a fonte da verdade.

Erros da API: { "error": { "code", "message", "details" } }.
Sem microsserviços, fila, cache ou front em framework SPA.
```
