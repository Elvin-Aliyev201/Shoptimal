# Generic Dockerfile for any @shoptimal/* node service.
# Build with: docker build --build-arg SERVICE=auth-service -f infra/docker/node-service.Dockerfile .

FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG SERVICE
RUN pnpm --filter "@shoptimal/${SERVICE}" build

FROM node:20-alpine AS runner
ARG SERVICE
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/${SERVICE}/dist ./dist
COPY --from=build /repo/apps/${SERVICE}/package.json ./
COPY --from=build /repo/node_modules ./node_modules
CMD ["node", "dist/index.js"]
