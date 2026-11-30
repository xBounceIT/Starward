# syntax=docker/dockerfile:1

FROM node:24-alpine AS dependencies
WORKDIR /app

COPY --from=ghcr.io/pnpm/pnpm:12-alpine /opt/pnpm /opt/pnpm
RUN for bin in pnpm pn pnpx pnx; do ln -s "/opt/pnpm/$bin" "/usr/local/bin/$bin"; done

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM dependencies AS production-dependencies
RUN pnpm prune --prod

FROM dependencies AS builder
# Only application build inputs; tests and the runtime launcher do not rebuild Vite.
COPY vite.config.ts tsconfig.json ./
COPY src ./src
ARG APP_VERSION=0.0.0-dev
RUN node -e "const fs = require('node:fs'); const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); pkg.version = process.env.APP_VERSION; fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');" \
    && pnpm build

FROM node:24-alpine AS runtime
WORKDIR /app

# node:24-alpine's node user is UID/GID 1000; linked copies can use the
# numeric IDs without reading the base stage filesystem.
COPY --link --from=production-dependencies --chown=1000:1000 /app/node_modules ./node_modules
COPY --link --chown=1000:1000 server.mjs ./server.mjs
COPY --link --from=builder --chown=1000:1000 /app/package.json ./package.json
COPY --link --from=builder --chown=1000:1000 /app/dist ./dist
COPY --link --from=builder --chown=1000:1000 /app/src/assets/fonts/OFL-*.md ./licenses/

ARG APP_VERSION=0.0.0-dev

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV APP_VERSION=${APP_VERSION}

LABEL org.opencontainers.image.title="Vesta Frontend" \
      org.opencontainers.image.description="Vesta Password Manager - TanStack Start frontend" \
      org.opencontainers.image.version="${APP_VERSION}"

USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
