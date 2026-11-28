# Contrato HTTP · Contas e histórico de compras

Base `/api/v1`. Erros mantêm `{ "error": { "code", "message", "details" } }`. O DTO de usuário desta feature é `{ id, name, email }`. As rotas com sessão usam o cookie `vp.sid`.

## Contas

| Método e rota         | Sessão exigida | Entrada                          | Sucesso                 | Erros esperados                       |
| --------------------- | -------------- | -------------------------------- | ----------------------- | ------------------------------------- |
| `POST /auth/register` | Não            | JSON `{ name, email, password }` | 201 `{ user }` e sessão | 400 em dados inválidos, 409, 415, 429 |
| `POST /auth/login`    | Não            | JSON `{ email, password }`       | 200 `{ user }` e sessão | 400, 401, 415, 429                    |
| `POST /auth/logout`   | Sim            | JSON `{}`                        | 204 e remoção da sessão | 401, 415                              |
| `GET /auth/me`        | Sim            | —                                | 200 `{ user }`          | 401                                   |

- `unauthenticated` identifica 401 de rota protegida. `invalid_credentials` identifica 401 de login com a mensagem “E-mail ou senha inválidos.”
- `email_taken` identifica 409 de e-mail já cadastrado após normalização. `rate_limited` identifica 429.
- POST exige `Content-Type: application/json`, incluindo o parâmetro opcional de charset. Outros tipos recebem 415 `unsupported_media_type`. JSON malformado preserva 400 `invalid_request` da 001. A proteção das rotas é aplicada mesmo quando o body contém um identificador de usuário.

## Pagamentos

- **`POST /payments`** exige sessão e JSON. Mantém corpo, 201 e tratamento de erros do [contrato de criação da 001](../../001-checkout-pix/contracts/http-api.md#post-apiv1payments). O proprietário vem da sessão. `userId` e campos de valor no corpo são ignorados. Sem sessão, 401 para requisição JSON.
- **`GET /payments/:id`** exige sessão, valida UUID e devolve 200 com o [DTO atual](../../001-checkout-pix/contracts/http-api.md#get-apiv1paymentsid), incluindo `isSettled`, mais `events[]`. Cada evento tem `fromStatus` (pode ser `null`), `toStatus`, `source` e `createdAt` em ISO 8601. Eventos do mais antigo para o mais novo. Pagamento ausente, de terceiro ou legado recebe 404 `payment_not_found`. O status pendente continua consultável pelo navegador da mesma origem até ficar resolvido.
- **`GET /payments?page=1`** exige sessão, aceita página inteira positiva e usa 1 quando ausente. Retorna 400 `validation_error` para valor inválido. Valores monetários continuam em centavos.

```json
{
  "data": [
    {
      "id": "uuid",
      "status": "PENDING",
      "amountCents": 3990,
      "currency": "BRL",
      "createdAt": "2026-11-27T12:00:00.000Z",
      "product": { "slug": "ebook-node-do-zero", "title": "E-book Node do Zero", "imageUrl": null }
    }
  ],
  "page": 1,
  "pageSize": 10,
  "total": 1,
  "totalPages": 1
}
```

Histórico usa `createdAt DESC, id DESC` e retorna somente pagamentos do dono autenticado. `total` conta todas as compras dessa conta. `totalPages = ceil(total / 10)` e vale 0 para conta vazia. Página além do fim retorna 200, com `data: []` e os totais da conta. Os DTOs de pagamento excluem contato do comprador, identificador interno do gateway e payload de evento.

Saúde e catálogo continuam públicos. O protocolo com o gateway continua documentado na [referência do projeto](../../../docs/gateway/juntosefaz.md).

## Evidência de validação

Em 28/11/2026, 75 testes de integração aprovaram os contratos HTTP junto com 185 testes unitários. A seleção inclui autenticação, tipo de conteúdo, sessão, CSRF das páginas, propriedade de pagamentos, 10/1/0 itens do histórico, total por dono, eventos ordenados e exclusão dos campos internos. O Compose aplicou a migração em banco vazio e preservou uma compra legada sem dono numa base da 001.
