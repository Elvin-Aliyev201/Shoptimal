FROM node:20-alpine AS builder
RUN apk add --no-cache openssl && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --no-frozen-lockfile
RUN cd packages/db-postgres && pnpm exec prisma generate

FROM node:20-alpine
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app /app
WORKDIR /app/apps/catalog-service
EXPOSE 4002
# Apply pending migrations once at boot, then start the service.
# `prisma migrate deploy` is a no-op when DB is already up-to-date.
CMD ["sh", "-c", "cd /app/packages/db-postgres && pnpm exec prisma migrate deploy && cd /app/apps/catalog-service && node_modules/.bin/tsx src/index.ts"]
