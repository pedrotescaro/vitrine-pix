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
