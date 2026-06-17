FROM node:20-alpine AS builder
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --no-frozen-lockfile

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app /app
WORKDIR /app/apps/ai-service
EXPOSE 4004
CMD ["node_modules/.bin/tsx", "src/index.ts"]
