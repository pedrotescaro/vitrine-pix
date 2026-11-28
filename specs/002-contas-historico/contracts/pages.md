# Contrato das páginas · Contas e histórico de compras

## Navegação e formulários

| Método | Rota                      | Comportamento                                                                                          |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| GET    | `/cadastro`               | Formulário de nome, e-mail e senha.                                                                    |
| POST   | `/cadastro`               | Valida e cria conta e sessão. Responde com 303 para `/` após sucesso.                                  |
| GET    | `/entrar`                 | Formulário de e-mail e senha. Persiste `next` validado ao exibir ou reexibir o formulário.             |
| POST   | `/entrar`                 | Inicia sessão e responde 303 para `next` válido ou `/`. Credenciais inválidas reexibem com 401.        |
| POST   | `/sair`                   | Encerra a sessão, limpa o cookie e redireciona ao início com 303.                                      |
| GET    | `/produtos/:slug`         | Visitante vê “Entre para comprar” com link de retorno. Usuário autenticado vê nome e e-mail editáveis. |
| POST   | `/produtos/:slug/comprar` | Exige sessão e token. Usa identidade do servidor e segue o contrato de compra da 001.                  |
| GET    | `/minhas-compras`         | Exige sessão. Lista 10 compras por página ou mostra estado vazio com link para a vitrine.              |
| GET    | `/pagamentos/:id`         | Exige sessão e busca do dono. Exibe Pix, status e linha do tempo. Recurso invisível recebe 404.        |

Todos os POSTs de páginas usam `_csrf` em um partial EJS. Token inválido ou ausente responde com a página de erro e 403 na sessão correspondente. Acesso a páginas protegidas sem autenticação recebe 303 para `/entrar?next=<caminho-codificado>`. A validação de `next` preserva caminho e query internos, descartando endereços externos, caminhos iniciados em `//`, barras invertidas ou caracteres de controle. O fallback é `/`.

Erros de campo retornam 422, preservando nome e e-mail quando recebidos. Duplicidade de cadastro reexibe o formulário com 409. Limites retornam 429. Senhas e tokens nunca são repostos por valores vindos do POST. O formulário renderizado usa token válido gerado pelo servidor. Rótulos de erro são associados aos campos e anunciados quando aplicável.

Visitantes têm “Entrar” e “Criar conta”. Usuários com sessão têm saudação, “Minhas compras” e formulário com botão “Sair”. Itens de histórico mostram miniatura quando disponível, título, valor, data e selo de status. A paginação preserva o histórico de navegação e a página vazia permite voltar às compras ou à vitrine. O parâmetro `page` tem o mesmo formato da API.

A linha do tempo usa textos no `view-helpers.ts`. O primeiro evento usa “Criação” quando `fromStatus` é nulo. As outras origens são API, Webhook, Consulta (`POLL`), Manual e Simulador. Exibir data, estado anterior quando disponível e estado novo, em ordem cronológica. O polling da página preserva a consulta a cada 5 s com `isSettled`, para ao concluir ou ao expirar a sessão e conserva a opção de entrar novamente.

Usar a composição visual do checkout atual, com teclado, foco visível e controles acessíveis em 1280 px e 375 px. O produto público, a apresentação de Pix e os erros de gateway seguem o [contrato de páginas da 001](../../001-checkout-pix/contracts/pages.md).

## Evidência de validação

Em 28/11/2026, o fluxo foi executado no navegador contra `createApp`, banco descartável e gateway simulado. A ordem de foco alcançou busca, navegação, e-mail, senha, envio e recuperação sem armadilha. Uma conta listou 11 compras em duas páginas; outra listou somente sua compra e recebeu a mesma página 404 ao tentar abrir o detalhe da primeira. Login, histórico e detalhe foram conferidos sem rolagem horizontal em 1280 px e 375 px. As capturas estão em `docs/img/feature-002-*.jpg`.
