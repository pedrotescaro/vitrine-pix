# Decisões

Registro curto de decisões e suposições. Formato: data, decisão, motivo, alternativa descartada.

## 2026-11-27: Gateway Juntos Se Faz em vez de Pagsmile

Motivo: sandbox self-service e documentação pública. Pagsmile exige contato comercial e KYC.
Alternativa: integrar as duas. Fica como próximo passo via interface `PaymentGateway`.

## 2026-11-27: Banco próprio como fonte da verdade

Motivo: o staging não persiste dados nem valida transições.
Consequência: máquina de estados e histórico (`PaymentEvent`) no nosso back-end.

## 2026-11-27: Assinatura de webhook por HMAC SHA-256 (suposição)

Motivo: a documentação não descreve payload nem assinatura de webhook.
Decisão: header `x-signature` com HMAC SHA-256 do corpo bruto usando `WEBHOOK_SECRET`. Se o gateway documentar outro formato, trocar só o verificador.

## 2026-11-27: EJS (SSR) em vez de React/Next

Motivo: EJS é requisito da vaga e SSR reduz trabalho de front no prazo. Interatividade com JS vanilla (polling e copiar código).
Alternativa: Next.js, que eu já uso no Stacklyst. Descartado para alinhar com a stack da empresa.

## 2026-11-27: Spec Kit v1.4.5 com Codex (padrão) e Claude Code

Motivo: fluxo spec-driven rastreável; os dois agentes compartilham os mesmos artefatos.

## 2026-11-27: `gatewayPaymentId` sem índice único; webhook busca por `reference`

Motivo: os exemplos da documentação mostram o mesmo id em todas as criações e o staging não persiste. Um unique quebraria a segunda compra.
Alternativa: unique no id do gateway. Rever depois da Fase 0 se os ids reais forem únicos.

## 2026-11-27: Simulador ligado por `ENABLE_SIMULATOR`, não só por `NODE_ENV`

Motivo: o Pix do staging não é pagável e o gateway não entrega webhooks. Sem o simulador, o avaliador nunca vê um pagamento aprovado na demo hospedada.
Proteção: exige login, só atua em pagamentos do próprio usuário, respeita a máquina de estados e registra `source=simulator`. Em produção real a flag fica `false` e a rota não existe.

## 2026-11-27: "Atualizar status" como reconciliação defensiva

Motivo: `GET /payments/:id` do staging devolve dados demonstrativos (sempre `pending`). A rota fica pronta para um gateway real e só aplica transições válidas.

## 2026-11-27: Node.js 24 LTS em vez de 22

Motivo: é a versão instalada na máquina de desenvolvimento e é LTS ativa. Evita diferença entre local, Docker e CI.

## 2026-11-27: Logo em SVG com texto em fonte do sistema

Motivo: SVG escala sem perder qualidade e serve de favicon e de logo no app. O texto usa Inter/Segoe UI/Arial em vez de curvas, então pode variar um pouco entre máquinas.
Alternativa: converter o texto em caminhos (paths) num editor vetorial. Fica para a entrega, se der tempo.

## 2026-11-27: Commits sem coautoria de IA; uso de IA documentado

Motivo: preferência do autor. A transparência exigida pelo desafio fica no README (seção "Uso de inteligência artificial") e em `docs/AI_USAGE.md`.

## 2026-11-27: TypeScript 6.0 em vez de 7.0

Motivo: o TypeScript 7 (reescrito em Go) acabou de sair e o `typescript-eslint` ainda só aceita `<6.1`. Sem isso, o lint com regras de tipo quebraria.

## 2026-11-27: Prisma 7.10.1 (estável) com driver adapter `pg`

Motivo: a tag `latest` do pacote `prisma` aponta para uma release candidate (8.0.0-rc). Uso a última estável. No Prisma 7 a conexão é por driver adapter (`@prisma/adapter-pg`), sem motor binário.
Consequência: a CLI `prisma` fica em `dependencies` (não em dev), porque a imagem Docker roda `prisma migrate deploy` ao subir.

## 2026-11-27: Override do pacote `effect` para 3.22.5

Motivo: `npm audit` apontou ReDoS (alta) no `effect <=3.22.0`, dependência da CLI do Prisma. O conserto sugerido pelo npm rebaixava o Prisma para a 6. Forcei a versão corrigida da mesma major via `overrides` no package.json: `npm audit` ficou com 0 vulnerabilidades, e migrate e generate continuam funcionando.

## 2026-11-27: Docker Compose como ambiente local de avaliação

Motivo: com `NODE_ENV=production`, o `env.ts` exige o token e recusa os segredos de exemplo, o que bloquearia quem roda a demo direto do `.env.example`. O Compose usa `NODE_ENV=development` por padrão. Um deploy real define `production` com segredos de verdade.
Proteção extra: o logger só usa o pino-pretty se ele estiver instalado. Na imagem de produção, que não tem o pino-pretty, o log sai em JSON em vez de derrubar o processo.

## 2026-11-27: `createApp(deps)` com injeção de dependência

Motivo: o app recebe logger e checagem de banco prontos (na Fase 2, também o gateway). Testes usam versões falsas e rodam sem banco nem rede. É o mesmo "D" do SOLID usado no `PaymentGateway`.

## 2026-11-27: Corpo grande demais responde 413 `payload_too_large`

Motivo: o contrato inicial juntava JSON malformado e corpo grande no 400 `invalid_request`. O 413 é o status HTTP correto para corpo grande demais. Contrato atualizado.

## Melhoria futura: imagem Docker de ~770 MB

A CLI do Prisma (necessária para `migrate deploy`) traz cerca de 200 MB. Uma opção é rodar as migrations num container separado de "migrate" e tirar a CLI da imagem final.
