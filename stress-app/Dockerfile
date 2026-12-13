# syntax=docker/dockerfile:1

# ============================================================================
# Etapa 1: dependencias
# ----------------------------------------------------------------------------
# Se copian solo los manifiestos para aprovechar la caché de Docker: si el
# código cambia pero las dependencias no, esta capa no se reconstruye.
# ============================================================================
FROM node:20-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json* ./
# Si existe package-lock.json se usa "npm ci" (reproducible). Si no, se usa
# "npm install" para que el primer build no falle.
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# ============================================================================
# Etapa 2: build
# ============================================================================
FROM node:20-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ============================================================================
# Etapa 3: runtime
# ----------------------------------------------------------------------------
# "output: standalone" deja el servidor mínimo en .next/standalone.
# Se ejecuta como usuario sin privilegios.
# ============================================================================
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

CMD ["node", "server.js"]
