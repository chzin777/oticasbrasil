FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
# Download que falha num pacote opcional não derruba o npm ci: confere o TypeScript e reinstala, para não guardar instalação incompleta no cache
RUN (npm ci && npx --no-install tsc --version) || (npm ci && npx --no-install tsc --version)
COPY . .
# O navegador compara este commit com o /api/health para se atualizar sozinho após cada deploy
ARG GIT_COMMIT=dev
ENV NEXT_PUBLIC_GIT_COMMIT=$GIT_COMMIT
RUN npm run build

FROM node:22-alpine AS runtime
# Commit e versão aparecem no /api/health: o deploy blue/green só vira o tráfego quando a cor nova responde com eles
ARG GIT_COMMIT=dev
ARG APP_VERSION=dev
ENV NODE_ENV=production GIT_COMMIT=$GIT_COMMIT APP_VERSION=$APP_VERSION
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.mjs ./next.config.mjs
# Pasta inteira: listar arquivo por arquivo deixava módulo novo de fora e o site não ligava
COPY --from=build /app/server ./server
EXPOSE 3000
CMD ["node", "server/index.js"]
