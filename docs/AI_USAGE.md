# Uso de inteligência artificial

Exigência do desafio (item 8). Uma entrada por sessão de trabalho.

## Ferramentas

| Ferramenta | Para quê |
|---|---|
| GitHub Spec Kit v1.4.5 | Estruturar spec, plano e tarefas de cada feature |
| Codex CLI | Geração de tarefas, implementação e testes |
| Claude Code | Especificação, planejamento, análise de consistência e revisão de código |
| Claude (chat) | Análise da vaga e do desafio, montagem do setup inicial e desta documentação |

## Como eu reviso o que a IA gera

- Leio cada diff antes de aceitar e rodo os testes localmente.
- Testes de regras de pagamento são escritos antes e vistos falhando.
- Confiro chamadas ao gateway contra a documentação oficial e contra respostas reais do staging (`docs/gateway/samples.md`).
- Um agente revisa o código implementado pelo outro antes do PR.
- Nada que eu não consiga explicar vai para a branch principal.

## Registro

| Data | Ferramenta | Etapa | O que foi feito com IA | Finalidade | Revisão e teste |
|---|---|---|---|---|---|
| 27/11/2026 | Claude (chat) | Setup | Leitura da vaga, do desafio e da doc do gateway; criação de AGENTS.md, SPEC_KIT.md, constituição, specs de entrada e script de setup | Organizar o trabalho antes do código | Revisei os textos. O setup do Spec Kit foi rodado depois, pelo Claude Code (linha abaixo) |
| 27/11/2026 | Claude Code | Setup | Leitura do enunciado oficial, da vaga e da doc do gateway; revisão da spec (docs/SPEC.md v2) com correções sobre ids repetidos, GET demonstrativo, webhooks simulados e simulador por flag; ajustes de consistência nos docs do starter | Alinhar a spec ao que o desafio realmente pede antes de escrever código | Conferi as correções contra a doc do gateway; ids repetidos serão confirmados na Fase 0 com curl |
| 27/11/2026 | Claude Code | Setup | Instalação do uv (winget) e do Spec Kit v1.4.5 com `scripts/speckit-setup.sh`: Codex como padrão, Claude Code em paralelo, extensão git e constituição aplicada | Preparar o fluxo spec-driven | Conferi `.specify/integration.json` (versão 1.4.5, codex e claude), a constituição em `.specify/memory/` igual à de `docs/speckit/` e que AGENTS.md, README.md e CLAUDE.md não foram sobrescritos |
| 27/11/2026 | Claude Code | Identidade visual e documentação | Redesenho em SVG do logo fornecido pelo Pedro (`src/public/img/logo.svg`, `logo-dark.svg`, `icon.svg`); README reescrito com objetivo, stack, integração, andamento e seção de IA; criação do repositório privado no GitHub | Ter identidade visual reutilizável no app e um README que já cumpre o checklist do desafio | SVG renderizado e conferido em fundo claro, escuro e em 32 px; README revisado contra o checklist do enunciado |
