# ---------- Interface (Angular) ----------
FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY angular.json tsconfig.json tailwind.config.js index.html ./
COPY public/ ./public/
COPY src/ ./src/
RUN npx ng build

# ---------- Server (NestJS) ----------
FROM node:24-alpine AS server
WORKDIR /app/server-nest
COPY server-nest/package.json server-nest/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server-nest/ ./
RUN npx prisma generate && npm run build && npm prune --omit=dev --no-audit --no-fund

# ---------- Runtime ----------
FROM node:24-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app/server-nest
COPY --from=web /app/dist /app/dist
COPY --from=server /app/server-nest/package.json /app/server-nest/prisma.config.ts ./
COPY --from=server /app/server-nest/node_modules ./node_modules
COPY --from=server /app/server-nest/dist ./dist
COPY --from=server /app/server-nest/prisma ./prisma
COPY --from=server /app/server-nest/scripts ./scripts
# prisma.config.ts reads the connection settings through this module.
COPY --from=server /app/server-nest/src/shared/database-url.ts ./src/shared/database-url.ts

USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" || exit 1

# DATABASE_URL and JWT_SECRET come from the environment (see .env.example).
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node dist/main"]
