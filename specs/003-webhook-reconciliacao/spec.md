# Especificação da feature 003 · Webhook, reconciliação e simulador

**Feature Branch**: `003-webhook-reconciliacao`

**Created**: 28/11/2026

**Status**: Proposta para revisão

**Input**: O status de um pagamento deve acompanhar notificações autênticas, verificações solicitadas pelo comprador, cancelamentos permitidos e simulações de demonstração. Todas as mudanças precisam ser auditáveis, e a API deve ter documentação navegável.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Processar notificações confiáveis (Priority: P1)

Como responsável pela operação, quero que notificações autênticas atualizem o pagamento uma única vez, para que o histórico local continue confiável mesmo quando o provedor repetir ou enviar eventos fora de ordem.

**Why this priority**: Uma notificação incorreta pode mudar o resultado financeiro exibido ao comprador. Autenticidade, idempotência e respeito às transições são o núcleo de segurança desta feature.

**Independent Test**: Enviar notificações válidas, inválidas, repetidas e com transições impossíveis para um pagamento conhecido. Somente a primeira mudança válida deve alterar o status, e todas as tentativas precisam ter resultado auditável.

**Acceptance Scenarios**:

1. **Given** um pagamento pendente, **When** chega uma notificação autêntica de aprovação, **Then** o pagamento fica aprovado e recebe um evento com origem de notificação.
2. **Given** uma notificação já processada, **When** a mesma notificação chega novamente, **Then** o status e a linha do tempo não são duplicados.
3. **Given** um pagamento em estado final, **When** chega uma notificação autêntica que tentaria voltar a um estado anterior, **Then** o pagamento não muda e a entrega fica registrada como transição ignorada.
4. **Given** uma notificação sem autenticidade comprovada, **When** ela é recebida, **Then** a solicitação é rejeitada sem revelar detalhes de validação nem alterar o pagamento.

---

### User Story 2 - Verificar e cancelar a própria compra (Priority: P1)

Como comprador autenticado, quero consultar novamente o provedor e cancelar uma cobrança ainda pendente, para corrigir um status atrasado ou desistir antes da conclusão.

**Why this priority**: O sandbox não atualiza o estado de forma confiável. A verificação manual e o cancelamento dão ao comprador ações reais sem abrir acesso a pagamentos de outra conta.

**Independent Test**: Uma conta atualiza e cancela um pagamento próprio pendente; outra conta tenta as mesmas ações. A primeira recebe o novo resultado e a segunda não descobre se o pagamento existe.

**Acceptance Scenarios**:

1. **Given** um pagamento próprio pendente, **When** o comprador solicita uma verificação e o provedor informa um novo estado permitido, **Then** o pagamento e a linha do tempo são atualizados.
2. **Given** que o provedor informa o mesmo estado já salvo, **When** o comprador solicita uma verificação, **Then** o sistema confirma a consulta sem criar uma mudança inexistente.
3. **Given** um pagamento próprio pendente, **When** o comprador solicita cancelamento, **Then** o cancelamento é confirmado e aparece na linha do tempo.
4. **Given** um pagamento que não está pendente, **When** o comprador tenta cancelar, **Then** recebe uma explicação de conflito e o status permanece igual.
5. **Given** um pagamento de outra conta, **When** o comprador tenta verificar ou cancelar, **Then** recebe o mesmo resultado de recurso inexistente.

---

### User Story 3 - Demonstrar resultados do pagamento (Priority: P2)

Como avaliador da aplicação, quero simular aprovação, recusa ou expiração em um pagamento próprio, para visualizar o fluxo completo sem movimentar dinheiro real.

**Why this priority**: O ambiente de testes gera um código Pix não pagável e não persiste as ações. Sem o simulador, o avaliador não consegue observar os estados finais da aplicação.

**Independent Test**: Com o modo de demonstração ligado, criar três pagamentos pendentes e concluir cada um com um resultado permitido. Com o modo desligado, a mesma entrada não deve existir.

**Acceptance Scenarios**:

1. **Given** o modo de demonstração ligado e um pagamento próprio pendente, **When** o avaliador escolhe aprovação, recusa ou expiração, **Then** o pagamento assume o estado escolhido e registra a origem de simulação.
2. **Given** o modo de demonstração desligado, **When** alguém procura a ação de simulação, **Then** ela não é oferecida nem reconhecida.
3. **Given** um pagamento de outra conta ou uma transição impossível, **When** o avaliador tenta simular, **Then** nenhum dado é alterado.

---

### User Story 4 - Consultar a referência da API (Priority: P3)

Como avaliador ou pessoa desenvolvedora, quero consultar uma documentação navegável da API, para entender as rotas, autenticação, entradas, respostas e erros sem precisar ler o código-fonte.

**Why this priority**: A documentação melhora a avaliação e a manutenção, mas depende dos contratos das histórias anteriores estarem estáveis.

**Independent Test**: Abrir a documentação local e conferir que todas as rotas públicas e protegidas aparecem com seus formatos de sucesso e erro, incluindo webhook, verificação, cancelamento e simulação.

**Acceptance Scenarios**:

1. **Given** a aplicação em execução, **When** alguém abre `/docs`, **Then** encontra uma referência navegável das rotas disponíveis.
2. **Given** uma rota protegida ou autenticada por assinatura, **When** a pessoa consulta sua documentação, **Then** entende o requisito de acesso sem que qualquer segredo real seja exibido.
3. **Given** um erro esperado, **When** a pessoa consulta a rota, **Then** encontra o formato padronizado do erro e os principais códigos possíveis.

### Edge Cases

- A notificação autêntica não contém identificador próprio; o conteúdo estável da mensagem precisa impedir processamento repetido.
- Duas cópias da mesma notificação chegam quase ao mesmo tempo.
- A referência da notificação não corresponde a nenhum pagamento local.
- O pagamento muda entre a consulta ao provedor e a tentativa de aplicar o novo estado.
- O comprador solicita verificações repetidas em menos de dez segundos.
- O provedor demora, fica indisponível ou devolve estado desconhecido durante verificação, cancelamento ou simulação.
- O cancelamento ou a simulação são repetidos depois que o pagamento já chegou a um estado final.
- Uma notificação válida chega para um pagamento legado sem proprietário.
- A documentação é aberta sem token nem sessão e não pode incluir valores reais de credenciais.

## Requirements _(mandatory)_

### Functional Requirements

- **RF-001**: O sistema DEVE aceitar notificações de mudança de estado somente quando sua autenticidade puder ser comprovada.
- **RF-002**: Uma notificação sem autenticidade comprovada DEVE ser rejeitada sem alterar pagamentos e sem revelar o motivo técnico da falha.
- **RF-003**: O sistema DEVE reconhecer uma notificação repetida por seu identificador; quando ele estiver ausente, DEVE usar uma impressão estável do conteúdo para impedir duplicidade.
- **RF-004**: Cada recebimento de notificação DEVE registrar identificador, pagamento relacionado quando encontrado, validade, resultado, horário de recebimento e horário de conclusão.
- **RF-005**: Uma notificação autêntica repetida ou com transição impossível DEVE ser reconhecida sem duplicar eventos nem alterar o estado do pagamento.
- **RF-006**: O recebimento de uma notificação autêntica DEVE terminar em até um segundo, inclusive quando a transição for ignorada.
- **RF-007**: Somente a conta proprietária DEVE poder solicitar uma nova verificação ou o cancelamento de um pagamento; pagamentos ausentes, legados ou de outra conta DEVEM produzir o mesmo resultado de recurso inexistente.
- **RF-008**: A verificação DEVE consultar o estado atual no provedor e aplicar somente uma transição permitida; estado igual ao local não DEVE criar evento de mudança.
- **RF-009**: Uma conta NÃO DEVE conseguir iniciar mais de uma verificação do mesmo pagamento dentro de dez segundos.
- **RF-010**: O cancelamento DEVE ser permitido somente para pagamento pendente e DEVE devolver conflito nos demais estados.
- **RF-011**: Toda mudança aplicada por notificação, verificação, cancelamento ou simulação DEVE gerar exatamente um evento com a origem correspondente.
- **RF-012**: O modo de demonstração DEVE permitir aprovação, recusa e expiração somente em pagamentos pendentes da conta autenticada.
- **RF-013**: Quando o modo de demonstração estiver desligado, seus controles e entradas DEVEM permanecer indisponíveis.
- **RF-014**: As páginas de pagamento DEVEM oferecer verificação, cancelamento e simulação quando aplicáveis, preservar foco e mensagens acessíveis e refletir o novo estado sem exigir conhecimento técnico.
- **RF-015**: Falhas do provedor DEVEM usar o formato de erro já adotado pelo projeto, manter o estado local seguro e não expor credenciais nem respostas internas.
- **RF-016**: A aplicação DEVE oferecer em `/docs` uma referência navegável de todas as rotas atuais, seus requisitos de acesso, entradas, respostas de sucesso e erros esperados.
- **RF-017**: Exemplos e testes da documentação NÃO DEVEM conter tokens, segredos, dados pessoais reais nem permitir uma cobrança real por padrão.

### Key Entities _(include if feature involves data)_

- **Entrega de notificação**: representa cada tentativa recebida, sua identidade idempotente, pagamento relacionado quando conhecido, validade, resultado e tempos de processamento.
- **Pagamento**: compra existente cujo estado só pode avançar por transições permitidas e cuja propriedade limita as ações do comprador.
- **Evento do pagamento**: registro imutável de uma mudança de estado, incluindo estado anterior, estado novo, origem e data.
- **Configuração de demonstração**: decisão do ambiente que torna as ações de simulação disponíveis ou ausentes.
- **Documento da API**: referência pública dos contratos HTTP atuais, sem valores secretos.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: 100% das notificações autênticas válidas atualizam o pagamento uma única vez; dez repetições produzem uma única mudança e um único evento.
- **SC-002**: 100% das notificações sem autenticidade ou com transição impossível preservam o estado anterior do pagamento.
- **SC-003**: Toda notificação autêntica recebe resposta em menos de um segundo nos cenários automatizados, inclusive duplicidade e transição ignorada.
- **SC-004**: Um comprador consegue verificar ou cancelar um pagamento próprio em até duas ações visíveis e recebe retorno compreensível sobre o resultado.
- **SC-005**: Tentativas de duas contas diferentes sobre o mesmo pagamento não revelam sua existência e não alteram nenhum dado em 100% dos cenários de acesso cruzado.
- **SC-006**: Um avaliador consegue demonstrar aprovação, recusa e expiração sem dinheiro real, e cada resultado aparece na página e na linha do tempo.
- **SC-007**: A referência navegável documenta 100% das rotas existentes, com acesso, entrada, sucesso e principais erros, sem conter qualquer credencial real.
- **SC-008**: Todas as verificações automatizadas usam credenciais fictícias e nenhum teste depende da disponibilidade do staging real.

## Assumptions

- A conta, a sessão, a propriedade do pagamento, o histórico e a máquina de estados das features anteriores serão reutilizados.
- O banco local continua sendo a fonte da verdade, porque o ambiente de testes do provedor não persiste mudanças de estado de forma confiável.
- Como o provedor não documenta entrega nem autenticação de notificações, o projeto mantém um contrato próprio, já registrado nas decisões do repositório.
- Uma notificação autêntica com transição impossível é considerada recebida e auditada, evitando reenvios inúteis.
- O modo de demonstração é destinado apenas a desenvolvimento e à demo de avaliação; em um ambiente real de produção ele permanece desligado.
- A documentação da API cobre o comportamento implementado no repositório, mas não executa automaticamente ações financeiras.
