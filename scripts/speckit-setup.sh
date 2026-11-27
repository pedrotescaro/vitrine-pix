#!/usr/bin/env bash
# Instala o Spec Kit na versão pinada e prepara o projeto para Codex (padrão) e Claude Code.
# Para incluir o Pi também: SPECKIT_EXTRA_AGENTS="claude pi" npm run speckit:setup
# Pode rodar quantas vezes quiser: o que já estiver pronto é pulado.
set -euo pipefail

SPECKIT_VERSION="${SPECKIT_VERSION:-v1.4.5}"
DEFAULT_AGENT="codex"
read -r -a EXTRA_AGENTS <<< "${SPECKIT_EXTRA_AGENTS:-claude}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

say()  { printf '\n\033[1m> %s\033[0m\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { echo "Falta '$1'. Instale: $2"; exit 1; }; }

need git "https://git-scm.com"
need uv  "curl -LsSf https://astral.sh/uv/install.sh | sh"

say "Spec Kit ${SPECKIT_VERSION}"
installed="$(specify version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)"
if [ "$installed" != "${SPECKIT_VERSION#v}" ]; then
  uv tool install --force specify-cli --from "git+https://github.com/github/spec-kit.git@${SPECKIT_VERSION}"
else
  echo "já instalado ($installed)"
fi

# O init com --force mescla arquivos. Guardo os nossos para garantir que nada seja sobrescrito.
backup="$(mktemp -d)"
for f in AGENTS.md CLAUDE.md README.md SPEC_KIT.md; do [ -f "$f" ] && cp "$f" "$backup/"; done

if [ ! -f .specify/integration.json ]; then
  say "Inicializando Spec Kit com ${DEFAULT_AGENT} como padrão"
  specify init --here --force --non-interactive --ignore-agent-tools \
    --integration "$DEFAULT_AGENT" --script sh
else
  echo "Spec Kit já inicializado"
fi

for agent in "${EXTRA_AGENTS[@]}"; do
  if grep -q "\"${agent}\"" .specify/integration.json; then
    echo "${agent} já instalado"
  else
    say "Instalando ${agent} em paralelo"
    specify integration install "$agent" --script sh
  fi
done

for f in "$backup"/*; do [ -f "$f" ] && cp "$f" "$ROOT/"; done
rm -rf "$backup"

say "Extensão git (branches numeradas 001-, 002-...)"
specify extension add git 2>/dev/null || echo "já instalada ou indisponível"

# Constituição do projeto: só substitui se ainda for o modelo vazio do Spec Kit.
const=".specify/memory/constitution.md"
if [ ! -f "$const" ] || grep -q '\[PROJECT_NAME\]' "$const"; then
  say "Aplicando constituição de docs/speckit/constitution.md"
  mkdir -p .specify/memory
  cp docs/speckit/constitution.md "$const"
else
  echo "constituição já personalizada, mantida"
fi

say "Ferramentas de agente"
command -v codex  >/dev/null || warn "Codex CLI não encontrado: npm i -g @openai/codex"
command -v claude >/dev/null || warn "Claude Code não encontrado: npm i -g @anthropic-ai/claude-code"
if [[ " ${EXTRA_AGENTS[*]} " == *" pi "* ]]; then
  command -v pi >/dev/null || warn "Pi não encontrado: npm i -g @earendil-works/pi-coding-agent"
fi

specify check || true

cat <<'EOF'

Pronto. Próximo passo: leia SPEC_KIT.md e AGENTS.md.
  Codex:  $speckit-specify   (skills em .agents/skills)
  Claude: /speckit-specify   (skills em .claude/skills)
  Pi:     /speckit.specify   (opcional, prompts em .pi/prompts)
EOF
