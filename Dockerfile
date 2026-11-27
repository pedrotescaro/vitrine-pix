# Build em três estágios (multi-stage):
#   deps    → instala todas as dependências (inclui as de desenvolvimento, para compilar)
#   build   → gera o client do Prisma e compila o TypeScript para dist/
#   runtime → imagem final enxuta: só dependências de produção, dist/ e arquivos do Prisma
# Resultado: a imagem final não carrega compilador, testes nem código-fonte TypeScript.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# Sem o aviso "nova versão do npm" no log de cada subida.
ENV NPM_CONFIG_UPDATE_NOTIFIER=false

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Código compilado (inclui o client gerado do Prisma e o seed).
COPY --from=build /app/dist ./dist
# Schema, migrations e config: a CLI do Prisma precisa deles para `migrate deploy`.
COPY prisma ./prisma
COPY prisma.config.ts ./
# Arquivos estáticos e (na Fase 3) as views EJS não passam pelo tsc: copiados à parte.
COPY src/public ./dist/src/public
COPY docker/entrypoint.sh ./docker/entrypoint.sh

# Roda sem privilégios de root.
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "./docker/entrypoint.sh"]
