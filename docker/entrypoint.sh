#!/bin/sh
# Ordem de subida do container da aplicação:
#   1. aplica as migrations pendentes (seguro rodar sempre)
#   2. roda o seed (idempotente: upsert por slug)
#   3. inicia o servidor
# `exec` faz o Node virar o processo principal e receber o SIGTERM do Docker,
# o que ativa o desligamento gracioso do server.ts.
set -e

echo "> aplicando migrations"
npx prisma migrate deploy

echo "> seed"
node dist/prisma/seed.js

echo "> iniciando servidor"
exec node dist/src/server.js
