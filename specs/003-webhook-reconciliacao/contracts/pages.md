# Contrato das páginas · Ações e demonstração do pagamento

## Página de pagamento

`GET /pagamentos/:id` mantém o contrato da feature 002 e acrescenta um bloco de ações depois do status e antes da linha do tempo.

- **Atualizar status** aparece enquanto o pagamento tiver identificador do gateway. Envia POST com CSRF, respeita o intervalo de dez segundos e volta ao detalhe com mensagem de consulta concluída.
- **Cancelar pagamento** aparece apenas em `PENDING`. Pede confirmação textual na própria página, envia POST com CSRF e volta ao detalhe cancelado.
- **Modo demonstração** aparece apenas quando a configuração estiver ligada e o pagamento estiver `PENDING`. Explica que não movimenta dinheiro e oferece Aprovar, Recusar e Expirar.
- Cada formulário tem rótulo ou nome acessível, foco visível e botão independente. A ordem de teclado acompanha a ordem visual.
- Sem JavaScript, todos os fluxos funcionam por POST/303/GET. JavaScript opcional pode impedir clique duplo, mas não é requisito de funcionamento.

## Rotas de página

| Método | Rota                        | Comportamento                                                                 |
| ------ | --------------------------- | ----------------------------------------------------------------------------- |
| POST   | `/pagamentos/:id/atualizar` | Exige dono e CSRF, reconcilia e redireciona 303 ao detalhe.                   |
| POST   | `/pagamentos/:id/cancelar`  | Exige dono, CSRF e `PENDING`, cancela e redireciona 303 ao detalhe.           |
| POST   | `/pagamentos/:id/simular`   | Só existe no modo demo; aceita estado permitido e redireciona 303 ao detalhe. |

Avisos são códigos de uma lista fechada na query do redirecionamento (`status-atualizado`, `status-confirmado`, `pagamento-cancelado`, `simulacao-aplicada`) e viram texto no servidor. Texto arbitrário recebido na URL nunca é refletido. Erros de validação, conflito e gateway usam a página de erro atual com retorno seguro: "Voltar ao pagamento", com o caminho montado no servidor a partir do UUID da rota.

## Documentação da API

`GET /docs` abre uma interface separada da navegação de compra. Precisa funcionar no Docker e sem CDN, ter título claro, permitir localizar uma rota e exibir schemas e exemplos sem segredo. Em 375 px pode rolar internamente sem causar rolagem horizontal na aplicação de compra.
