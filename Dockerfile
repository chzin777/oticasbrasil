FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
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
COPY --from=build /app/server/schema.sql ./server/schema.sql
COPY --from=build /app/server/catalog-seed.json ./server/catalog-seed.json
COPY --from=build /app/server/index.js ./server/index.js
COPY --from=build /app/server/admin.js ./server/admin.js
COPY --from=build /app/server/integration.js ./server/integration.js
COPY --from=build /app/server/settings.js ./server/settings.js
COPY --from=build /app/server/engagement.js ./server/engagement.js
COPY --from=build /app/server/asaas.js ./server/asaas.js
COPY --from=build /app/server/shop-extras.js ./server/shop-extras.js
COPY --from=build /app/server/promotions.js ./server/promotions.js
COPY --from=build /app/server/referrals.js ./server/referrals.js
COPY --from=build /app/server/guests.js ./server/guests.js
COPY --from=build /app/server/correios.js ./server/correios.js
COPY --from=build /app/server/media.js ./server/media.js
COPY --from=build /app/server/productUrl.js ./server/productUrl.js
EXPOSE 3000
CMD ["node", "server/index.js"]
