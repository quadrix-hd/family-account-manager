# syntax=docker/dockerfile:1
# ---------- Family Account Manager – production image ----------
ARG NODE_VERSION=22-alpine

FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:${NODE_VERSION} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:${NODE_VERSION} AS runner
LABEL org.opencontainers.image.source="https://github.com/quadrix-hd/family-account-manager" \
      org.opencontainers.image.title="Family Account Manager"
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    TZ=Europe/Berlin
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app
# Standalone server (contains only the required node_modules)
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# Setup/helper scripts + schema (run without npm dependencies)
COPY --from=build --chown=app:app /app/scripts ./scripts
COPY --from=build --chown=app:app /app/schema ./schema
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
