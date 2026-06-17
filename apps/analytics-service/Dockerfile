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
WORKDIR /app/apps/analytics-service
EXPOSE 4005
CMD ["node_modules/.bin/tsx", "src/index.ts"]
