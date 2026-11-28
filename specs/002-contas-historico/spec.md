# Especificação da feature 002 · Contas e histórico de compras

**Branch** `002-contas-historico`
**Data** 27/11/2026
**Estado** Proposta para revisão
**Origem** [Descrição da feature](../../docs/speckit/features/002-contas-historico.md) e [briefing detalhado](../../docs/prompts/feature-002.md).

## Esclarecimentos registrados

- E-mail de conta é único, comparado sem diferenciar maiúsculas. Nome tem 2 a 100 caracteres e e-mail, até 254.
- Senha tem pelo menos 8 caracteres, com uma letra e um número, e no máximo 72 bytes. A sessão vence após 7 dias sem atividade.
- O login permite cinco tentativas falhas por combinação de IP e e-mail normalizado em 15 minutos. Senha incorreta e e-mail desconhecido recebem a mesma mensagem. O cadastro também tem limite por IP.
- Pagamentos anteriores à feature 002 são preservados sem dono. Pagamento sem dono, inexistente ou de outro usuário devolve 404 a quem estiver autenticado.
- Todos os formulários POST das páginas exigem proteção CSRF. Operações POST da API aceitam apenas JSON e usam a mesma sessão da interface web.
- Histórico paginado em 10 itens. Uma página válida além do fim retorna vazia. A linha do tempo começa pelo evento mais antigo.
- Recuperação de senha, confirmação de e-mail, atribuição de compras antigas e as funções da feature 003 ficam fora do escopo.

## Cenários e testes de aceite

### US1 · Criar conta e gerenciar a sessão (P1)

Como comprador, quero criar conta, entrar e sair para voltar à loja com minha identidade reconhecida.

1. Ao registrar dados válidos, a conta é criada e o comprador entra imediatamente. Cadastro repetido com outra capitalização do e-mail é rejeitado.
2. Um login válido leva o comprador de volta à página interna solicitada, ou à vitrine como destino padrão. Uma senha incorreta e um e-mail desconhecido recebem mensagem idêntica.
3. A sexta tentativa falha para a mesma combinação de IP e e-mail em 15 minutos recebe 429. Ao sair, a sessão anterior deixa de dar acesso.
4. Cabeçalho de visitante oferece “Entrar” e “Criar conta”. Cabeçalho autenticado mostra saudação, “Minhas compras” e “Sair”. Os formulários preservam campos úteis em caso de erro e limpam a senha.

### US2 · Comprar e consultar apenas os próprios pagamentos (P1)

Como comprador, quero abrir um produto, comprar com meus dados preenchidos e acompanhar o andamento com privacidade.

1. Visitante vê “Entre para comprar” no produto. A API de compra exige sessão. A página de acompanhamento redireciona o visitante ao login com retorno para a página pedida.
2. Com sessão, o comprador vê nome e e-mail preenchidos e pode editá-los para aquela compra. O servidor grava como dono o usuário autenticado e obtém o preço em centavos do produto cadastrado.
3. Com duas contas, cada uma enxerga a própria compra. Consultar pela URL ou pela API uma compra de outra conta ou sem dono retorna 404.
4. A compra continua a exibir o código Pix quando disponível. Em caso de falha do gateway, a tentativa gravada fica acessível ao próprio comprador. O acompanhamento da compra pendente continua funcionando.

### US3 · Revisar compras e mudanças de status (P2)

Como comprador, quero ver minhas compras e saber quando e por que o status registrado mudou.

1. “Minhas compras” mostra miniatura quando disponível, produto, valor, data e status, da compra mais recente para a mais antiga. A paginação tem 10 itens e respeita a conta autenticada.
2. Conta sem compras vê um estado vazio com link para a vitrine. Página além do fim exibe estado vazio e permite voltar às páginas disponíveis.
3. Ao abrir uma compra própria, vejo a linha do tempo com data, status anterior quando houver, status novo e origem traduzida. O evento inicial aparece como “Criação”. A API devolve `events[]` na mesma ordem.

## Requisitos funcionais

| ID     | Requisito                                                                                                                    | História |
| ------ | ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| RF-001 | Cadastrar nome, e-mail único e senha válida. Armazenar só o hash da senha e iniciar sessão após o cadastro.                  | US1      |
| RF-002 | Entrar com e-mail e senha, renovar o identificador da sessão, identificar a conta atual, expirar por inatividade e sair.     | US1      |
| RF-003 | Usar mensagens genéricas para credenciais inválidas e limitar tentativas de login, cadastro e criação de pagamento.          | US1/US2  |
| RF-004 | Exigir token CSRF nos POSTs de página e `application/json` nos POSTs da API com sessão.                                      | US1/US2  |
| RF-005 | Redirecionar visitantes de páginas protegidas ao login com 303 e aceitar somente retorno interno. API protegida devolve 401. | US1/US2  |
| RF-006 | Adaptar navegação, formulários e estados de erro para contas e sessão, em desktop e celular.                                 | US1      |
| RF-007 | Exigir sessão para comprar, preencher os dados de contato e vincular toda nova compra à conta da sessão.                     | US2      |
| RF-008 | Aplicar controle de acesso pelo dono nas consultas de detalhe e preservar compras antigas sem proprietário.                  | US2      |
| RF-009 | Preservar as regras de preço, status e eventos do checkout Pix, inclusive acompanhamento e tratamento de falhas.             | US2      |
| RF-010 | Listar só as compras da conta, com ordenação estável, 10 por página, totais corretos e estado vazio.                         | US3      |
| RF-011 | Expor os eventos do pagamento próprio com data, status e origem, em ordem cronológica, sem dados internos de integração.     | US3      |
| RF-012 | Expor cadastro, login, logout, usuário atual e histórico por API com os mesmos dados e controles de acesso das páginas.      | US1/US3  |

## Entidades

- **Conta** guarda identificador, nome, e-mail normalizado, hash de senha e data de cadastro.
- **Sessão** identifica a conta autenticada até a saída ou a expiração.
- **Pagamento** registra a compra, o preço aplicado, o estado e, para compras novas, a conta proprietária.
- **Evento do pagamento** registra status anterior, status novo, origem e data da transição.

## Critérios mensuráveis

- **CA-001** Completar cadastro, compra, histórico, abertura da linha do tempo e logout em 1280 px e 375 px.
- **CA-002** Com duas sessões independentes, rejeitar a consulta cruzada e a consulta de compra legada tanto pela página quanto pela API.
- **CA-003** Rejeitar o sexto login falho na janela definida e todo POST de página com CSRF ausente ou inválido. A sessão anterior ao login ou encerrada no logout deixa de funcionar.
- **CA-004** Com 11 compras próprias e uma de terceiro, listar 10 e 1 nas duas primeiras páginas, retornar uma terceira vazia e informar total 11. Ordenar cronologicamente os eventos de cada compra.
- **CA-005** Passar nas verificações de qualidade e nos testes existentes e novos, aplicando a migração no Docker. Registrar o resultado dos testes de segurança antes e depois da implementação.
