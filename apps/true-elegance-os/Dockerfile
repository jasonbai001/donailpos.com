# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5174 \
    PLATFORM_DB_PATH=/var/lib/true-elegance/platform.sqlite
WORKDIR /app
RUN mkdir -p /var/lib/true-elegance && chown node:node /var/lib/true-elegance && chmod 700 /var/lib/true-elegance
# Server modules use only Node built-ins. No node_modules, source maps, test
# accounts, local databases, .env files or development mail enter this stage.
COPY --from=build /app/dist ./dist
COPY server/index.mjs server/platform.mjs server/openclaw.mjs server/diagnostics.mjs server/client-ip.mjs ./server/
USER node
EXPOSE 5174
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["node", "--input-type=module", "-e", "try { const r = await fetch('http://127.0.0.1:' + process.env.PORT + '/readyz', { signal: AbortSignal.timeout(3000) }); process.exit(r.ok ? 0 : 1); } catch { process.exit(1); }"]
CMD ["node", "server/index.mjs"]
