FROM node:24-bookworm-slim AS dependencies
WORKDIR /build
COPY package*.json ./
RUN npm ci --omit=dev

FROM postgres:16-bookworm
WORKDIR /opt/rudia
COPY --from=dependencies /usr/local/bin/node /usr/local/bin/node
COPY --from=dependencies /build/node_modules ./node_modules
COPY scripts/config.mjs scripts/recovery.mjs scripts/recovery-loop.mjs ./scripts/
COPY deploy/recovery/inventory.sql ./deploy/recovery/inventory.sql
RUN install -d -o postgres -g postgres -m 700 /var/lib/rudia-proof
USER postgres
HEALTHCHECK --start-period=10m --interval=10m CMD ["node","scripts/recovery-loop.mjs","--health"]
ENTRYPOINT ["node"]
CMD ["scripts/recovery-loop.mjs"]
