# ── Stage 1: build ────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /src

# Exact pins + committed lockfile: the build installs exactly what was reviewed (specs/tech-stack.md).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ── Stage 2: production dependencies only, installed fresh ────────────────────
FROM node:22-alpine AS deps
WORKDIR /src
COPY package.json package-lock.json ./
# npm leaves empty scope folders (@esbuild, @types) for skipped optional dev packages; drop them.
RUN npm ci --omit=dev --ignore-scripts \
 && find node_modules -mindepth 1 -type d -empty -delete

# ── Stage 3: runtime ──────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Read by container registries (GHCR). public/badge.js embeds an Inter font subset under OFL-1.1.
LABEL org.opencontainers.image.licenses="Apache-2.0 AND OFL-1.1"

COPY --from=builder --chown=node:node /src/package.json ./package.json
COPY --from=deps --chown=node:node /src/node_modules ./node_modules
COPY --from=builder --chown=node:node /src/dist ./dist
# The embeddable script, served as written apart from the verifier base filled in at startup.
COPY --chown=node:node public ./public
# Apache-2.0 asks that the licence and the NOTICE travel with every copy, the image included.
COPY --chown=node:node LICENSE NOTICE ./

# The official image's unprivileged user.
USER node

EXPOSE 3000

# No curl/wget in the image: Node's own fetch asks /healthz, which also checks the database.
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "dist/server.js"]
