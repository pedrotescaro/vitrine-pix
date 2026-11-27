# 002: Contas e histórico de compras

## Specify

```
Como comprador, quero criar uma conta com nome, e-mail e senha, entrar e sair,
para que minhas compras fiquem associadas a mim.

Só quem está logado pode comprar. Ao comprar logado, nome e e-mail já vêm
preenchidos com os dados da conta.

Quero uma página "Minhas compras" com todos os meus pagamentos, do mais recente
para o mais antigo, mostrando produto, valor, data e status. Ao abrir um
pagamento, vejo a linha do tempo de mudanças de status (quando mudou, de qual
para qual e por qual origem).

Ninguém pode ver ou mexer nos pagamentos de outra pessoa, nem descobrindo o
endereço. Tentativas repetidas de login errado devem ser freadas.

A API também precisa de rotas para cadastro, login, logout e histórico.
```

## Clarify

- Senha: mínimo 8 caracteres, com pelo menos uma letra e um número.
- E-mail único, comparado sem diferenciar maiúsculas.
- Sessão expira em 7 dias de inatividade.
- Login: 5 tentativas por 15 minutos por IP + e-mail.
- Pagamento de outro usuário responde 404 (não 403), para não revelar que existe.
- Mensagem de login errado é genérica ("e-mail ou senha inválidos").
- Histórico paginado de 10 em 10.
- Sem recuperação de senha nem confirmação de e-mail (fora do escopo).
- Pagamentos criados na 001 sem usuário ficam como estão.

## Plan

```
User: id uuid, name, email unique (lowercase), passwordHash, createdAt.
Payment.userId passa a ser preenchido em toda compra nova.
Sessões em tabela "session" via connect-pg-simple.
CSRF (csrf-csrf, double submit) em todos os formulários POST das páginas.
Middleware requireAuth para páginas (redireciona para /entrar) e API (401).
Rotas: GET/POST /cadastro, GET/POST /entrar, POST /sair, GET /minhas-compras,
POST /api/v1/auth/register, /login, /logout, GET /api/v1/payments (paginado).
GET /api/v1/payments/:id passa a incluir events[] e filtra por userId.
```
