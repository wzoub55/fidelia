FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates fontconfig fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/docs/juridique/confidentialite-fidelia.md ./docs/juridique/confidentialite-fidelia.md
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/db ./db
RUN install -d -o node -g node -m 700 /var/lib/rudia-maintenance
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health?probe=readiness').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["sh", "-c", "node scripts/production.mjs && exec node server.js"]
