FROM node:20-alpine AS builder
RUN apk add --no-cache vips-dev build-base python3 && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --no-frozen-lockfile

FROM node:20-alpine
RUN apk add --no-cache vips
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app /app
WORKDIR /app/apps/storage-service
EXPOSE 4006
VOLUME ["/data"]
CMD ["node_modules/.bin/tsx", "src/index.ts"]
