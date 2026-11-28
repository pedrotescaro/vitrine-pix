# Pesquisa técnica · Webhook, reconciliação e simulador

## R1 · Corpo bruto antes do parser JSON

**Decisão**: montar a rota exata do webhook antes de `express.json()` e aplicar `express.raw({ type: "application/json", limit: "32kb" })` somente nela. Depois da assinatura, o módulo converte os bytes para JSON e valida o objeto.

**Motivo**: a assinatura precisa representar exatamente os bytes recebidos. Recriar o JSON após o parser pode mudar espaços, ordem e escapes e produzir uma assinatura diferente. A rota dedicada evita guardar corpo bruto nas demais requisições.

**Alternativas consideradas**: `verify` global no parser JSON, que manteria bytes de toda requisição; parser JSON antes do webhook, que perde a representação original. Ambas ampliam o risco e a superfície sem necessidade.

## R2 · Assinatura HMAC do contrato local

**Decisão**: `x-signature` contém o HMAC SHA-256 hexadecimal do corpo bruto usando `WEBHOOK_SECRET`. O verificador exige 64 caracteres hexadecimais, transforma assinatura recebida e esperada em buffers do mesmo tamanho e usa comparação em tempo constante. Cabeçalho ausente ou malformado recebe o mesmo 401 genérico.

**Motivo**: a documentação do gateway não define entrega nem autenticação. O contrato local já está registrado em `docs/DECISIONS.md`; a validação estrita torna o script e os testes reproduzíveis sem sugerir que seja um formato oficial do provedor.

**Alternativas consideradas**: comparar textos com `===`, vulnerável a diferença de tempo; assinar o objeto convertido, que não preserva bytes; aceitar vários formatos sem documentação, que aumenta ambiguidade.

## R3 · Idempotência e concorrência no PostgreSQL

**Decisão**: derivar uma chave idempotente do `eventId` validado ou do SHA-256 do corpo bruto. Cada recebimento tem seu próprio UUID. O índice único parcial de `data-model.md` reserva o `eventId` para a primeira entrega autêntica. O processamento grava entrega, transição do pagamento e `PaymentEvent` numa transação; a restrição única decide corridas entre duas cópias. Cada duplicata ganha uma linha `IGNORED_DUPLICATE` e retorna 200. A trava otimista já usada em `PaymentRepository.transition` impede sobrescrever uma mudança concorrente.

**Motivo**: verificações prévias sem restrição no banco têm condição de corrida. O PostgreSQL continua sendo a fonte da verdade e resolve concorrência mesmo com mais de uma instância.

**Alternativas consideradas**: conjunto em memória, perdido no restart e por instância; fila externa, excessiva para o prazo; confiar apenas no identificador do provedor, que é opcional no contrato local.

## R4 · Resultado de notificações

**Decisão**: assinatura inválida retorna 401. Notificação autêntica responde 200 mesmo quando duplicada, desconhecida ou com transição impossível, registrando `PROCESSED`, `IGNORED_DUPLICATE`, `IGNORED_INVALID_TRANSITION` ou `REJECTED`. Payload assinado inválido recebe 400 e fica `REJECTED` quando houver dados suficientes para o registro seguro.

**Motivo**: reenviar uma transição impossível ou uma referência desconhecida não a tornará válida. O 200 encerra retries inúteis, enquanto a auditoria preserva o diagnóstico. Somente falha de autenticação permanece 401.

**Alternativas consideradas**: 409 para transição inválida, que induz reenvio; 404 para referência desconhecida, que revela comportamento e também induz retry.

## R5 · Reconciliação, cancelamento e simulador

**Decisão**: ampliar `PaymentGateway` com `simulate(gatewayPaymentId, action)`. O serviço valida dono e estado local antes de chamar cancelamento ou simulação. A reconciliação consulta o gateway e só aplica estado diferente e permitido. O simulador aceita apenas `APPROVED`, `DECLINED` e `EXPIRED` e só é montado quando `ENABLE_SIMULATOR=true`.

**Motivo**: mantém URLs e palavras do provedor no adapter. Validar antes da chamada compensa o staging aceitar ações impossíveis. Rota ausente quando desligada é mais segura do que uma rota registrada que apenas verifica o ambiente depois.

**Alternativas consideradas**: chamar endpoints da Juntos Se Faz no controller; passar uma URL ou ação livre; registrar sempre e responder 403. Todas aumentam acoplamento ou superfície.

## R6 · Limite de verificação

**Decisão**: um limitador em memória com chave `userId + paymentId`, janela de 10 segundos e limite 1 protege API e formulário por uma instância. Guardas de sessão, dono e tipo de conteúdo vêm antes do consumo da cota.

**Motivo**: corresponde ao requisito e à arquitetura atual de uma instância. Compartilhar a chave entre os dois canais impede alternar API e página para contornar o limite.

**Alternativas consideradas**: timestamp persistido no pagamento, que mistura proteção operacional ao domínio; Redis, desnecessário nesta entrega; chave apenas por IP, que faz usuários do mesmo endereço se bloquearem.

## R7 · Interface OpenAPI

**Decisão**: manter `docs/openapi.yaml` como fonte revisável, carregar com `yaml` 2.9.1 e renderizar em `/docs` com `swagger-ui-express` 5.0.1 e tipos 4.1.8. A rota de documentação recebe uma política de conteúdo própria, limitada a recursos locais, porque a UI gera inicialização e estilos inline. O YAML bruto fica disponível em `/openapi.yaml`.

**Motivo**: o desafio pede documentação navegável. O YAML é fácil de revisar no PR e o pacote evita criar uma interface de documentação própria. As versões foram conferidas no registro npm em 28/11/2026.

**Alternativas consideradas**: documento HTML manual, que não valida contrato; objeto TypeScript grande, menos legível para avaliadores; `swagger-ui-dist` 5.36.0 com página própria, que evita o middleware mas exige manter HTML e inicializador; CDN, rejeitada por CSP, privacidade e funcionamento offline.

## R8 · Formulários progressivos e mensagens

**Decisão**: atualizar, cancelar e simular usam POSTs de página com CSRF e redirecionamento 303 ao detalhe. O resultado aparece por um código de aviso permitido na query, convertido em texto no servidor. Botões só aparecem quando a ação é aplicável; falhas continuam na página de erro padronizada.

**Motivo**: funciona sem JavaScript, não repete POST ao recarregar e reutiliza os mesmos serviços da API. Uma lista fechada de avisos impede refletir texto arbitrário na página.

**Alternativas consideradas**: chamadas JavaScript e atualização parcial do DOM, que duplicam estados e tratamento; mensagens persistidas em sessão, que acrescentam infraestrutura de flash sem outra necessidade.
