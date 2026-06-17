# Roadmap

> 2 phases. Coarse granularity. YOLO mode.

## Overview

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 1 | Restructure | Сжать 8 сервисов в 3, упростить schema, обновить docs | CORE-01..08, DB-01 | 4 |
| 2 | Redeploy | Снести старый стек на Dokploy и поднять новый (Postgres + Elasticsearch + 6 apps) | DB-02, SEARCH-01..02, DEPLOY-01..04 | 4 |

## Phase Details

### Phase 1: Restructure

**Goal:** Превратить монорепо из 8 микросервисов в 3 (`api`, `messenger`, `web`) + упростить shared-пакеты. БД одна — Postgres, через Prisma. Без RabbitMQ, без Mongo, без pgvector.

**Requirements:**
- CORE-01: `apps/api` создан и собирается
- CORE-02: `apps/messenger` создан и собирается
- CORE-03: `apps/web` остался Next.js, но почищен от старых концепций
- CORE-07: README отражает новую структуру
- CORE-08: Удалены `auth-service`, `catalog-service`, `order-service`, `gateway`, `ai-agent-service`, `analytics-service`, `notification-service`, `shared-events`, `db-mongo`
- DB-01: Prisma schema упрощена

**Success criteria:**
1. `apps/` содержит ровно: `api/`, `messenger/`, `web/`
2. `pnpm install && pnpm typecheck` проходит для каждого
3. Dockerfile у `api` и `messenger` собирает образ локально
4. README в корне описывает текущую структуру в 3 параграфа

> Note: Phase 1 was revised mid-execution (commit `e2d8257`) to split into 6 services
> instead of 3 (`auth-service`, `catalog-service`, `order-service`, `ai-service`,
> `analytics-service`, `web`). Phase 2 plans target the actual 6-service layout.

### Phase 2: Redeploy

**Goal:** Заменить 8 текущих Dokploy applications + compose-infra на новую упрощённую инфраструктуру: 2 БД-сервиса (Postgres, Elasticsearch) + 6 application-сервисов (`auth-service`, `catalog-service`, `order-service`, `ai-service`, `analytics-service`, `web`).

**Requirements:**
- DB-02: Postgres как отдельный Dokploy DB service
- SEARCH-01: Elasticsearch отдельным сервисом
- SEARCH-02: `catalog-service` `/search/products` дёргает развёрнутую Elasticsearch
- DEPLOY-01: каждый из 6 сервисов — отдельное Dokploy Application
- DEPLOY-02: subdomain + TLS на каждый
- DEPLOY-03: git push в `dusty-icebreaker` ребилдит автоматически
- DEPLOY-04: старые 8 Dokploy apps + compose-infra удалены

**Success criteria:**
1. `https://{auth,catalog,order,ai,analytics}.shoptimal.holy-water.app/health` → 200 (5 backend services)
2. `https://shoptimal.holy-water.app/` показывает Next.js storefront
3. Postgres + Elasticsearch видны в Dokploy UI как отдельные DB services
4. `git push origin dusty-icebreaker` автоматически передеплоивает все 6 apps

**Plans:** 5 plans

Plans:
- [x] 02-01-PLAN.md — Deploy artifacts (per-service `.env.example` + `dokploy/` manifests + Dockerfile validation)
- [x] 02-02-PLAN.md — Postgres Dokploy DB service + migration runbook (DB-02)
- [x] 02-03-PLAN.md — Elasticsearch Dokploy service + catalog-service wiring (SEARCH-01, SEARCH-02)
- [ ] 02-04-PLAN.md — Create 6 Dokploy applications + subdomains + TLS + GitLab auto-deploy (DEPLOY-01, DEPLOY-02, DEPLOY-03)
- [ ] 02-05-PLAN.md — Delete legacy 8 Dokploy apps + compose-infra + phase-wide smoke test (DEPLOY-04, SEARCH-02 end-to-end)
