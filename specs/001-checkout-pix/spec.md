# Feature Specification: Checkout Pix

**Feature Branch**: `001-checkout-pix`

**Created**: 2026-11-27

**Status**: Clarified

**Input**: Descrição do usuário: "Loja de produtos digitais (e-books, cursos curtos, templates) com compra via Pix. Como visitante, quero ver a lista de produtos com nome, descrição curta e preço, abrir um produto e comprar informando nome e e-mail. [...] Fora do escopo desta feature: contas de usuário, histórico, webhooks." (texto completo em `docs/speckit/features/001-checkout-pix.md`)

## Clarifications

### Session 2026-11-27

Respostas já definidas pelo Pedro na seção "Clarify" de `docs/speckit/features/001-checkout-pix.md`, registradas aqui no formato do Spec Kit.

- Q: Quais formas de pagamento? → A: Só Pix.
- Q: Quais moedas e limites de preço? → A: Só BRL. Preço mínimo R$ 1,00 e máximo R$ 10.000,00.
- Q: Como o catálogo é mantido? → A: 3 ou 4 produtos pré-carregados, sem tela de cadastro de produto.
- Q: Quais dados do comprador e quais limites? → A: Nome com 2 a 100 caracteres; e-mail em formato válido com até 254 caracteres. CPF não é pedido.
- Q: Com que frequência a página de status se atualiza? → A: A cada 5 segundos, parando em status final ou após 10 minutos.
- Q: Quanto esperar o gateway e quando tentar de novo? → A: Até 8 segundos por chamada; até 2 novas tentativas, só para excesso de requisições e falha temporária do gateway.
- Q: O que acontece se o gateway falhar depois de o pagamento ser registrado? → A: O pagamento vira "falhou", o motivo é guardado e o comprador pode tentar de novo (gera outro pagamento).
- Q: Como evitar cobrança duplicada por clique duplo? → A: O botão desabilita no envio e o identificador do nosso pagamento é enviado ao gateway como referência única.
- Q: Precisa de imagem de QR code? → A: Não. O gateway devolve só o código copia e cola; imagem de QR code é opcional, se sobrar tempo.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Comprar um produto com Pix (Priority: P1)

O visitante vê a vitrine, abre um produto, informa nome e e-mail e envia. O sistema registra o pagamento, pede a cobrança Pix ao gateway de testes e leva o visitante para a página de status com o código Pix para copiar.

**Why this priority**: É o coração do desafio (funcionalidade e integração com o gateway somam metade da nota). Sem isso não há produto.

**Independent Test**: Abrir a vitrine, escolher um produto, enviar nome e e-mail válidos e ver a página de status com valor, código Pix e status "pendente".

**Acceptance Scenarios**:

1. **Given** a vitrine com produtos ativos, **When** o visitante abre a página inicial, **Then** vê cada produto com nome, descrição curta e preço em reais.
2. **Given** a página de um produto, **When** o visitante envia nome e e-mail válidos, **Then** é levado à página de status com o nome do produto, o valor, o código Pix e o status "pendente".
3. **Given** a página de status, **When** o visitante clica em "Copiar código Pix", **Then** o código vai para a área de transferência e aparece a confirmação "Copiado".
4. **Given** um envio em que o navegador manda um valor diferente do preço, **When** o pagamento é registrado, **Then** o valor cobrado é o preço do produto no sistema.

---

### User Story 2 - Acompanhar o status sem recarregar (Priority: P2)

Na página de status, o visitante vê o status atual em texto e cor. A página se atualiza sozinha enquanto o pagamento está pendente e para quando chega a um status final.

**Why this priority**: Exibir o status é requisito mínimo do desafio. A atualização automática é o que torna a experiência boa.

**Independent Test**: Com um pagamento pendente aberto, mudar o status dele por outro meio e ver a página refletir a mudança em até 5 segundos, sem recarregar.

**Acceptance Scenarios**:

1. **Given** um pagamento pendente aberto na página de status, **When** o status muda para aprovado, **Then** a página mostra "Aprovado" em até 5 segundos e para de se atualizar.
2. **Given** um pagamento em status final, **When** a página é aberta, **Then** ela mostra o status e não fica se atualizando.
3. **Given** um pagamento pendente por mais de 10 minutos com a página aberta, **When** o limite é atingido, **Then** a página para de se atualizar e oferece um botão para recarregar.

---

### User Story 3 - Entender e se recuperar de erros (Priority: P2)

Quando algo dá errado (dados inválidos, gateway fora do ar, demora na resposta), o visitante vê uma mensagem clara do que aconteceu e do que pode fazer, sem perder o que preencheu.

**Why this priority**: Tratamento de erro e feedback visual são requisitos mínimos do desafio e contam em segurança e UX.

**Independent Test**: Enviar o formulário com e-mail inválido e, depois, com o gateway indisponível; nos dois casos ver uma mensagem clara e o formulário ainda preenchido.

**Acceptance Scenarios**:

1. **Given** a página do produto, **When** o visitante envia um e-mail inválido, **Then** vê a mensagem de erro ao lado do campo e o nome digitado continua lá.
2. **Given** o gateway fora do ar, **When** o visitante envia o formulário, **Then** vê "Não foi possível gerar a cobrança agora. Tente novamente em instantes." e o pagamento fica registrado como "falhou" com o motivo.
3. **Given** um envio do formulário, **When** o visitante clica duas vezes em "Comprar", **Then** apenas um pagamento é criado.

---

### User Story 4 - Avaliar pela API e subir com um comando (Priority: P3)

Quem avalia consegue criar e consultar pagamentos por uma API e subir a aplicação inteira com um único comando.

**Why this priority**: "Desenvolvimento de uma API" é requisito mínimo; subir com um comando facilita a avaliação, mas a experiência do comprador vem antes.

**Independent Test**: Com a aplicação subida por um único comando, criar um pagamento pela API e consultá-lo pelo identificador.

**Acceptance Scenarios**:

1. **Given** a aplicação no ar, **When** alguém pede a lista de produtos pela API, **Then** recebe os produtos ativos com preço.
2. **Given** um produto válido, **When** alguém cria um pagamento pela API, **Then** recebe o identificador, o valor, o status e o código Pix.
3. **Given** um identificador inexistente, **When** alguém consulta o pagamento, **Then** recebe "não encontrado" no formato padrão de erro.
4. **Given** uma máquina com o ambiente de containers instalado, **When** o avaliador roda o comando único de subida, **Then** a aplicação, o banco e os produtos de exemplo ficam disponíveis.

---

### Edge Cases

- Produto inexistente ou inativo no envio: mensagem "Produto indisponível" e nenhum pagamento criado.
- Gateway demora mais que o limite: pagamento vira "falhou" com motivo "tempo esgotado" e o comprador pode tentar de novo.
- Gateway recusa as credenciais da loja: o comprador vê a mensagem genérica de indisponibilidade; o detalhe fica só no registro interno, sem a credencial.
- Gateway responde que há requisições demais: o sistema tenta de novo até 2 vezes antes de desistir.
- Gateway devolve status final já na criação (aprovado, recusado ou falhou): a página de status mostra esse status e não fica se atualizando.
- Nome com espaços sobrando ou e-mail com letras maiúsculas: o sistema normaliza (remove espaços das pontas, e-mail em minúsculas) antes de validar.
- Corpo da requisição grande demais ou malformado: erro "requisição inválida" sem expor detalhes internos.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: O sistema MUST exibir os produtos ativos com nome, descrição curta e preço em reais.
- **FR-002**: O sistema MUST exibir a página de um produto com descrição completa, preço e o formulário de compra (nome e e-mail).
- **FR-003**: O sistema MUST validar nome (2 a 100 caracteres) e e-mail (formato válido, até 254 caracteres) no navegador e no servidor.
- **FR-004**: O sistema MUST usar sempre o preço do produto registrado no sistema como valor cobrado, ignorando qualquer valor enviado pelo cliente.
- **FR-005**: O sistema MUST registrar o pagamento como "pendente" antes de solicitar a cobrança ao gateway.
- **FR-006**: O sistema MUST enviar ao gateway o identificador do próprio pagamento como referência única da cobrança.
- **FR-007**: O sistema MUST guardar o identificador da cobrança no gateway e o código Pix devolvido.
- **FR-008**: O sistema MUST mostrar o código Pix com um botão de copiar e confirmação visual.
- **FR-009**: O sistema MUST exibir o status do pagamento com texto e cor (pendente, aprovado, recusado, falhou, cancelado, expirado, reembolsado).
- **FR-010**: A página de status MUST se atualizar sozinha a cada 5 segundos enquanto o pagamento estiver pendente e parar em status final ou após 10 minutos.
- **FR-011**: O sistema MUST aceitar apenas estas mudanças de status: de pendente para aprovado, recusado, falhou, cancelado ou expirado; de aprovado para reembolsado. Qualquer outra MUST ser rejeitada.
- **FR-012**: O sistema MUST registrar cada mudança de status com status anterior, novo status, origem e data, para auditoria.
- **FR-013**: Se o gateway falhar depois do registro do pagamento, o sistema MUST marcar o pagamento como "falhou", guardar o motivo e mostrar uma mensagem amigável com a opção de tentar de novo.
- **FR-014**: O sistema MUST esperar no máximo 8 segundos por resposta do gateway e tentar de novo até 2 vezes apenas em excesso de requisições ou falha temporária.
- **FR-015**: Em erro de validação, o sistema MUST mostrar a mensagem ao lado do campo e manter o que o visitante já preencheu.
- **FR-016**: O botão de compra MUST ficar desabilitado e mostrar "Processando..." após o primeiro clique.
- **FR-017**: O sistema MUST oferecer uma API para listar produtos, criar um pagamento e consultar um pagamento pelo identificador.
- **FR-018**: Toda resposta de erro da API MUST seguir um formato único com código, mensagem e detalhes.
- **FR-019**: Credenciais do gateway MUST ficar fora do repositório e nunca aparecer em respostas, páginas ou registros.
- **FR-020**: O sistema MUST oferecer uma verificação de saúde que informe se a aplicação e o banco estão funcionando.
- **FR-021**: A aplicação, o banco e os produtos de exemplo MUST subir com um único comando documentado.
- **FR-022**: O sistema MUST validar a configuração na inicialização e recusar subir se faltar algo obrigatório, dizendo o que falta.
- **FR-023** (melhoria, 27/11): A vitrine e a API MUST permitir buscar produtos por título ou descrição, sem diferenciar maiúsculas, com termo de até 80 caracteres.
- **FR-024** (melhoria, 27/11): Cada produto PODE ter uma imagem de capa; sem imagem, as páginas mostram um placeholder. Imagens têm texto alternativo com o título do produto.

### Key Entities

- **Produto**: item digital à venda. Identificador legível para endereço (slug), título, descrição, preço em centavos, se está ativo.
- **Pagamento**: uma tentativa de compra de um produto. Dados do comprador (nome, e-mail), valor em centavos copiado do produto na hora da compra, moeda, método, status, identificador e código Pix do gateway, motivo de falha, datas. Futuramente ligado a um usuário (feature 002).
- **Evento de pagamento**: registro de uma mudança de status. Status anterior, novo status, origem (criação pela API, consulta, ação manual, simulador, notificação do gateway), dados de contexto sem informação sensível, data.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Um visitante sai da página inicial e chega à página de status com o código Pix em menos de 1 minuto, em até 3 cliques e 2 campos preenchidos.
- **SC-002**: Com o gateway respondendo normalmente, a página de status aparece em até 3 segundos após o envio do formulário.
- **SC-003**: Uma mudança de status aparece na página aberta em até 5 segundos, sem recarregar.
- **SC-004**: Em 100% dos envios com valor adulterado pelo navegador, o valor cobrado é o preço do produto.
- **SC-005**: Clique duplo no botão de compra nunca gera mais de um pagamento.
- **SC-006**: Todo cenário de erro listado nos casos de borda mostra uma mensagem em português que diz o que aconteceu e o que fazer.
- **SC-007**: Um avaliador sem o projeto na máquina sobe a aplicação seguindo apenas o README em menos de 10 minutos.
- **SC-008**: Nenhuma credencial aparece no repositório, nas páginas, nas respostas da API ou nos registros.

## Assumptions

- O gateway usado é o ambiente de testes da Juntos Se Faz, que não persiste dados, não valida transições e gera código Pix não pagável. Por isso o sistema é a fonte da verdade do status (detalhes em `docs/gateway/juntosefaz.md`).
- Nesta feature não há contas: qualquer visitante compra informando nome e e-mail. A ligação com usuário entra na feature 002.
- A mudança de status depois da criação (notificação do gateway, verificação manual e simulador) entra na feature 003. Aqui a página já está pronta para refletir mudanças.
- Os valores dos produtos de exemplo ficam entre R$ 1,00 e R$ 10.000,00.
- O avaliador tem um ambiente de containers instalado para a subida com um comando; também haverá instruções sem containers.
- A interface é em português do Brasil e funciona em celular e computador.
