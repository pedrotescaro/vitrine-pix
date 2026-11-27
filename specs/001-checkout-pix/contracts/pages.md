# Contrato das páginas (EJS): Checkout Pix (001)

| Método | Rota                      | O que faz                                                                                                                                                                                                                                                              |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/`                       | vitrine: cards com título, resumo da descrição e preço formatado (`R$ 39,90`)                                                                                                                                                                                          |
| GET    | `/produtos/:slug`         | detalhe do produto + formulário (nome, e-mail). 404 amigável se o produto não existir ou estiver inativo                                                                                                                                                               |
| POST   | `/produtos/:slug/comprar` | valida; se houver erro, re-renderiza o formulário com os valores digitados e as mensagens ao lado de cada campo (422). Se der certo, redireciona (303) para `/pagamentos/:id`. Falha do gateway: re-renderiza com um aviso geral e um link para o pagamento que falhou |
| GET    | `/pagamentos/:id`         | status: produto, valor, código Pix com botão "Copiar código Pix", status em texto e cor; polling a cada 5 s em `GET /api/v1/payments/:id`, parando em status final ou após 10 min                                                                                      |

Regras de interface:

- Mobile first, um breakpoint (≥ 768 px).
- Campos com `required`, `minlength`/`maxlength` e `type="email"`.
- O botão de compra fica desabilitado e mostra "Processando..." no envio.
- Status: Pendente (âmbar), Aprovado (verde), Recusado/Falhou (vermelho), Cancelado/Expirado (cinza), Reembolsado (azul). Sempre com texto.
- Ao copiar, aparece "Copiado!" por 2 s; o resultado é anunciado por `aria-live`.
