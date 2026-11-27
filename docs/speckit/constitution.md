# Constituição do Vitrine Pix

Regras que valem para toda feature. Spec, plano, tarefas e código que violarem algum item precisam justificar a exceção na seção "Complexity Tracking" do plano.

## Princípios

### I. O nosso banco é a fonte da verdade

O sandbox da Juntos Se Faz não persiste dados e não valida transições de status. Todo pagamento é gravado no PostgreSQL antes de chamar o gateway. A máquina de estados mora no nosso back-end e rejeita transição inválida com 409. Toda mudança de status gera um `PaymentEvent` com origem (`api`, `webhook`, `poll`, `manual`, `simulator`).

### II. Dinheiro em centavos e valor vem do servidor

Valores ficam em inteiro (centavos) no banco e no domínio. A conversão para decimal acontece só no adapter do gateway. O preço sempre vem do produto no banco, nunca do corpo da requisição.

### III. Gateway atrás de uma interface

O código de negócio depende de `PaymentGateway`, nunca do cliente HTTP do provedor. Cada provedor é um adapter. Erros do provedor são convertidos em erros de domínio antes de sair do adapter.

### IV. Segurança por padrão (inegociável)

- Nenhum segredo em código, commit, log ou resposta. `.env` fora do git, `.env.example` sempre atualizado.
- Toda entrada validada com Zod (body, params, query e variáveis de ambiente no boot).
- Sessão em cookie httpOnly, `sameSite=lax`, `secure` em produção. CSRF em formulários. Senha com bcrypt.
- Rate limit em login, cadastro e criação de pagamento.
- Usuário só acessa os próprios pagamentos (404 para recurso de outro usuário).
- Webhook só é aceito com assinatura válida, comparada em tempo constante, e é idempotente.

### V. Teste antes nas regras de pagamento

Máquina de estados, conversão de valores, assinatura de webhook e criação de pagamento têm teste escrito antes da implementação e visto falhando. O gateway é mockado nos testes de integração. Teste contra o staging real é opcional e pulado sem token.

### VI. Simples e entregável no prazo

Prazo de 3 dias úteis. Uma aplicação pequena, funcional e bem documentada vale mais que uma grande e incompleta. Sem microsserviços, filas ou camadas que a feature não pede. Stack fixa: Node.js 24, TypeScript, Express 5, EJS, PostgreSQL 16, Prisma, Zod, Vitest, Docker Compose.

### VII. IA documentada e código entendido

Todo uso de IA é registrado em `docs/AI_USAGE.md` (ferramenta, etapa, o que foi gerado, finalidade, como foi revisado e testado). O Pedro precisa conseguir explicar qualquer linha numa entrevista técnica. Agente não faz commit de código que ele não revisou.

## Padrões de entrega

- Commits em português no padrão Conventional Commits.
- Formato único de erro da API: `{ "error": { "code", "message", "details" } }`.
- Logs estruturados com pino, redigindo `authorization`, `cookie` e campos de segredo.
- Uma feature por branch `NNN-nome`, um PR por feature, CI verde antes do merge.

## Governança

Esta constituição prevalece sobre preferências de implementação. Mudança nela exige registro em `docs/DECISIONS.md` com motivo e data, e versão nova abaixo.

**Version**: 1.0.0 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-27
