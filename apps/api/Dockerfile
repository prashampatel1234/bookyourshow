# syntax=docker/dockerfile:1
# ═══════════════════════════════════════════════════════════════════════════
# BookYourShow API: multi-arch image (linux/amd64 + linux/arm64 for Oracle A1)
# ═══════════════════════════════════════════════════════════════════════════

# ── Build: compile TypeScript (type errors fail the build) ──────────────────
FROM node:26-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
COPY prisma.config.ts ./
RUN --mount=type=cache,target=/root/.npm npm ci --fetch-retries=5
COPY tsconfig.json ./
COPY src ./src
RUN npx prisma generate && npx tsc -p . --declaration false --declarationMap false

# ── Runtime: production deps + compiled JS only ─────────────────────────────
FROM node:26-alpine AS production
WORKDIR /app
RUN apk add --no-cache dumb-init openssl \
 && addgroup -g 1001 -S nodejs && adduser -S bysapi -u 1001 -G nodejs
COPY package*.json ./
COPY prisma ./prisma/
COPY prisma.config.ts ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --fetch-retries=5 && npx prisma generate
COPY --from=builder /app/dist ./dist
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && chown -R bysapi:nodejs /app
USER bysapi
EXPOSE 5000
ENV NODE_ENV=production
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health/live || exit 1
ENTRYPOINT ["dumb-init", "--", "./docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
