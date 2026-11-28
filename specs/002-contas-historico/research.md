# Pesquisa técnica · Contas e histórico de compras

## Sessão persistente

Usar `express-session` com `connect-pg-simple`. A aplicação guarda a sessão no PostgreSQL e entrega ao navegador apenas seu identificador assinado. Usar `vp.sid`, `HttpOnly`, `SameSite=Lax`, `Secure` em produção, `rolling: true`, `maxAge` de sete dias, `resave: false` e `saveUninitialized: false`. O store pode atualizar a expiração sem regravar o conteúdo. A autorização em produção depende também de encaminhamento HTTPS confiável pelo proxy. [Documentação de express-session](https://github.com/expressjs/session#readme)

Criar a tabela `session` na migração do Prisma. A estrutura deve seguir o SQL do store, com `sid` como chave, `sess` do tipo PostgreSQL `json`, `expire` em `timestamp(6)` e índice em `expire`. Manter `createTableIfMissing: false` evita duas fontes de migração. Usar `conString` para que o store gerencie seu pool e chamar `close()` no encerramento da aplicação. Usar o banco de teste para validar persistência, expiração e reset entre casos. [SQL do connect-pg-simple](https://github.com/voxpelli/node-connect-pg-simple/blob/main/table.sql)

Depois da autenticação, regenerar o identificador e salvar a sessão antes de enviar a resposta. O dado de negócio na sessão autenticada é apenas `userId`. Ao sair, destruir a sessão e limpar o cookie com atributos de escopo compatíveis. Para sessão pré-login, inicializar e salvar um marcador `csrfReady` somente ao renderizar formulários anônimos. Isso permite validar o token no POST com o mesmo identificador e mantém a sessão anterior separada da autenticada.

## Senha e tentativas de acesso

Preferir bcrypt nativo com custo 12. Fazer um teste descartável de instalação, hash e comparação no mesmo `node:24-alpine` do Dockerfile. Se o candidato nativo falhar no ambiente alvo, validar `bcryptjs` com a mesma política e registrar a escolha. Verificar o limite de 72 bytes em UTF-8 e usar um hash fictício com o mesmo custo ao tratar e-mail desconhecido. [Instalação do bcrypt](https://github.com/kelektiv/node.bcrypt.js#install-via-npm) · [Alternativa bcryptjs](https://github.com/dcodeIO/bcrypt.js#readme)

Compartilhar o limitador de login entre páginas e API. Formar a chave com IP normalizado pelo `express-rate-limit` (incluindo IPv6) e e-mail normalizado no servidor. Limitar a cinco falhas a cada 15 minutos e manter os limites em memória nesta aplicação de uma instância. Para cadastro, assumir cinco tentativas por IP a cada 15 minutos. Preservar o limite existente da compra, de dez por minuto por IP.

## CSRF e tipo de conteúdo

Montar o parser de cookies depois de `express-session` e usar `csrf-csrf` com o identificador de sessão para selar o token. Renderizar `_csrf` nos POSTs de cadastro, login, saída e compra. Fazer um novo token quando a sessão for regenerada, invalidando o token associado à sessão anterior. Mapear `invalidCsrfTokenError` para `AppError` 403 para reaproveitar a página de erro. [Integração de csrf-csrf](https://github.com/Psifi-Solutions/csrf-csrf#getting-started)

As mutações da API com cookie exigem `application/json`, inclusive logout com `{}`. A aplicação já tem parsers globais para JSON e formulários. Adicionar a verificação explícita às rotas JSON, com 415 para outros tipos de conteúdo, e manter a política atual sem CORS entre origens. Testar ambos os canais para que um formulário de página nunca acione diretamente um POST da API.

## Compras históricas e ordenação

Manter `Payment.userId` opcional no banco com chave estrangeira e `onDelete: Restrict`. Para as compras novas, o serviço exige o identificador autenticado. A busca de detalhe filtra por `id` e `userId` na mesma consulta e devolve o mesmo 404 para compra ausente, legada ou de outra conta. Consultar histórico e contagem usando o mesmo dono. Usar `createdAt` e um desempate por `id` para manter ordem estável. Limitar os campos de eventos ao necessário para exibição. A origem “Criação” é inferida pelo evento sem status anterior e tem precedência quando eventos compartilham o horário. `POLL` aparece como “Consulta”.

## Dependências candidatas

| Pacote                            | Finalidade                         | Alternativa usando a base atual                                                 |
| --------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------- |
| `express-session`                 | Cookie e ciclo de vida da sessão   | Implementar assinatura, rotação, expiração e revogação no Express.              |
| `connect-pg-simple`               | Guardar sessões no PostgreSQL      | Implementar `Store` do Express com as operações necessárias no banco existente. |
| `bcrypt` ou `bcryptjs`            | Hash e comparação de senhas        | Uma implementação própria de bcrypt aumentaria o risco de erro e a manutenção.  |
| `csrf-csrf`                       | Validar token CSRF da sessão       | Usar um token por sessão com helpers próprios, exigindo mais código e testes.   |
| `cookie-parser`                   | Interface de cookies para o CSRF   | Ler e validar o cabeçalho `Cookie` em middleware próprio.                       |
| Tipos `@types` quando necessários | Tipagem TypeScript das bibliotecas | Escrever declarações locais para toda a API usada.                              |

O `latest` no registry do npm consultado em 27/11/2026 retornou `express-session` 1.19.0, `connect-pg-simple` 10.0.0, `bcrypt` 6.0.0, `bcryptjs` 3.0.3, `cookie-parser` 1.4.7 e `csrf-csrf` 4.1.0. Para os tipos, retornou `@types/express-session` 1.19.0, `@types/connect-pg-simple` 7.0.3, `@types/bcrypt` 6.0.0 e `@types/cookie-parser` 1.4.10. As versões fixadas e a confirmação do bcrypt nativo no Alpine estão no [registro de decisões](../../docs/DECISIONS.md). [Registry público do npm](https://registry.npmjs.org/)
