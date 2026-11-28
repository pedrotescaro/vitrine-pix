# SPEC_KIT.md

Como este projeto usa o GitHub Spec Kit com Codex e Claude Code.

## Versão e integrações

- Spec Kit pinado em **v1.4.5** (`scripts/speckit-setup.sh`, variável `SPECKIT_VERSION`).
- **Codex** é a integração padrão. Skills em `.agents/skills/`, chamadas com `$speckit-<comando>`.
- **Claude Code** instalado em paralelo. Skills em `.claude/skills/`, chamadas com `/speckit-<comando>`.
- **Pi** opcional. Prompts em `.pi/prompts/`, chamados com `/speckit.<comando>`.
- Estado em `.specify/integration.json`. A extensão `git` (branches numeradas) segue só a integração padrão, então os comandos `$speckit-git-*` aparecem só no Codex. No Claude, crie a branch à mão ou rode `specify integration use claude` antes.

Para atualizar: mude `SPECKIT_VERSION`, rode `npm run speckit:setup` e depois `npm run speckit:upgrade`. Revise o diff antes do commit.

### Selecionar Codex em um checkout existente

Na raiz do projeto, confira o agente selecionado e, se necessário, defina o Codex como padrão pelo CLI do Spec Kit. O comando mantém a instalação paralela do Claude.

```powershell
specify integration status
specify integration use codex
npm run speckit:check
```

A última saída deve indicar `Default integration: codex`. No Codex, invoque as skills pelo nome `$speckit-<comando>`. O plano da feature 002 está em [specs/002-contas-historico/](specs/002-contas-historico).

## Codex ou Claude?

Os dois leem os mesmos artefatos (`specs/`, constituição, AGENTS.md), então dá para trocar no meio. Uma divisão que funciona bem:

- **Claude Code** para Specify, Clarify, Plan e Analyze (texto, raciocínio, revisão de consistência).
- **Codex** para Tasks e Implement (execução e testes).
- Na revisão do PR, use o agente que não implementou para revisar o código do outro.

Regra única: um agente por vez na mesma feature. Feche um antes de abrir o outro.

## Fluxo padrão

```
Issue → Specify → Clarify → Plan → Tasks → Implement → Analyze/Checklist → PR
```

### 1. Issue

Abra uma issue com o template "Feature" (`.github/ISSUE_TEMPLATE/feature.yml`). O texto da issue é o insumo do Specify. As issues das três features já estão escritas em `docs/speckit/features/`.

```bash
gh issue create --title "001: Checkout Pix" --body-file docs/speckit/features/001-checkout-pix.md --label feature
```

### 2. Specify (o quê e por quê, sem tecnologia)

```
$speckit-specify <cole a seção "Specify" do arquivo da feature>
```

Gera `specs/NNN-nome/spec.md` e a branch (no Codex, pela extensão git).

### 3. Clarify

```
$speckit-clarify
```

Responda as perguntas. As respostas que eu já sei estão na seção "Clarify" do arquivo da feature. Não pule esta etapa: é aqui que somem os "depende".

### 4. Plan (como, com a stack)

```
$speckit-plan <cole docs/speckit/plan-base.md + a seção "Plan" da feature>
```

Gera `plan.md`, `research.md`, `data-model.md`, `contracts/` e `quickstart.md`. Confira o "Constitution Check" do plano.

### 5. Tasks

```
$speckit-tasks
```

Gera `tasks.md` ordenado por dependência, com `[P]` nas tarefas paralelizáveis.

**Antes de implementar, rode `$speckit-analyze`.** Ele cruza spec, plano e tarefas e acha furos sem alterar nada. Corrigir aqui é muito mais barato que depois do código.

### 6. Implement

```
$speckit-implement
```

Uma fase por vez, revisando entre elas (ver AGENTS.md). Se ficar algo para trás, `$speckit-converge` compara o código com a spec e adiciona as tarefas faltantes.

### 7. Analyze / Checklist

```
$speckit-analyze
$speckit-checklist segurança e validação de dados da API de pagamentos
```

Rode o analyze de novo e gere um checklist do tema mais arriscado da feature. Para pagamentos: segurança e validação. Para o front: UX e acessibilidade.

### 8. PR

```bash
gh pr create --fill --body-file .github/pull_request_template.md
```

O template pede link da spec, como testar, checklist da constituição e a entrada de uso de IA. CI verde antes do merge.

## Features planejadas

| #   | Feature                                    | Arquivo                                              | Dia   |
| --- | ------------------------------------------ | ---------------------------------------------------- | ----- |
| 001 | Checkout Pix (base, pagamento, status)     | `docs/speckit/features/001-checkout-pix.md`          | 1     |
| 002 | Contas e histórico de compras              | `docs/speckit/features/002-contas-historico.md`      | 2     |
| 003 | Webhook, reconciliação e simulador         | `docs/speckit/features/003-webhook-reconciliacao.md` | 2 e 3 |
| -   | Entrega: OpenAPI, README, deploy, AI_USAGE | sem spec, tarefa direta                              | 3     |

Meta: tudo pronto na terça, 01/12/2026.
