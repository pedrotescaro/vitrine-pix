# Contrato das páginas (EJS): Checkout Pix (001)

| Método | Rota                      | O que faz                                                                                                                                                                                                                                                              |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/`                       | vitrine: cards com título, resumo da descrição e preço formatado (`R$ 39,90`)                                                                                                                                                                                          |
| GET    | `/produtos/:slug`         | detalhe do produto + formulário (nome, e-mail). 404 amigável se o produto não existir ou estiver inativo                                                                                                                                                               |
| POST   | `/produtos/:slug/comprar` | valida; se houver erro, re-renderiza o formulário com os valores digitados e as mensagens ao lado de cada campo (422). Se der certo, redireciona (303) para `/pagamentos/:id`. Falha do gateway: re-renderiza com um aviso geral e um link para o pagamento que falhou |
| GET    | `/pagamentos/:id`         | status: produto, valor, código Pix com botão "Copiar código Pix", status em texto e cor; polling a cada 5 s em `GET /api/v1/payments/:id`, parando em status final ou após 10 min                                                                                      |

Comportamentos implementados (Fase 3 e melhoria da vitrine):

- `GET /?q=` busca por título ou descrição; o termo continua no campo de busca e o título mostra "N resultados para ...".
- Sem busca, a vitrine mostra carrossel de destaques (produtos com imagem) e a faixa de benefícios.
- A página de produto usa imagem + caixa de compra; no celular a caixa vem logo após a imagem.
- A página de status mostra a miniatura do produto e uma linha do tempo (pedido criado → pagamento via Pix → resultado).

- O formulário só envia nome e e-mail. O produto vem do slug da URL e o preço do banco.
- Falha de validação: 422. Falha do gateway: status do erro (502, 503, 504) com aviso geral e link para o pagamento que falhou.
- A página de status para de consultar quando a API devolve `isSettled: true` e então recarrega para mostrar o novo estado.
- Navegador pedindo uma rota inexistente ou um recurso não encontrado recebe a página de erro HTML (`pages/error.ejs`). A API continua respondendo JSON.
- `POST /produtos/:slug/comprar` divide com `POST /api/v1/payments` o mesmo limite: 10 por minuto por IP, e acima disso 429.
- CSS e JS são servidos com `?v=<versão>` (muda a cada subida do servidor) para o cache do navegador não segurar arquivo antigo depois de um deploy.

Regras de interface:

- Mobile first, um breakpoint (≥ 768 px).
- Campos com `required`, `minlength`/`maxlength` e `type="email"`.
- O botão de compra fica desabilitado e mostra "Processando..." no envio.
- Status: Pendente (âmbar), Aprovado (verde), Recusado/Falhou (vermelho), Cancelado/Expirado (cinza), Reembolsado (azul). Sempre com texto.
- Ao copiar, aparece "Copiado!" por 2 s; o resultado é anunciado por `aria-live`.
