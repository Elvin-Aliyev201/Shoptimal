# Requirements — v1

> Skeleton-only iteration. Each requirement is "structure + deploy works", not "business logic implemented".

## v1 Requirements

### Restructure
- [ ] **CORE-01**: Создан `apps/api` — единый Express сервис (auth + companies + products + orders), Prisma + Postgres
- [ ] **CORE-02**: Создан `apps/messenger` — Express сервис с webhook'ами WhatsApp/IG/TG и stub'ом LLM-агента
- [ ] **CORE-03**: `apps/web` (Next.js) показывает каталог + страницу товара с фильтрами и кнопкой "купить в один клик" (заглушка)
- [ ] **CORE-07**: README + docs обновлены под новую архитектуру (3 сервиса)
- [ ] **CORE-08**: Удалены старые сервисы из `apps/` (auth-service, catalog-service, order-service, gateway, ai-agent-service, analytics-service, notification-service), удалены лишние shared-пакеты (shared-events, db-mongo)

### Database
- [ ] **DB-01**: Prisma schema только Postgres: Company, User, Product, ProductVariant, Order, OrderItem
- [ ] **DB-02**: Postgres задеплоен отдельным Dokploy DB service

### Search
- [ ] **SEARCH-01**: Elasticsearch задеплоен отдельным Dokploy service
- [ ] **SEARCH-02**: В `api` есть endpoint `/search/products` который проксирует запрос в Elasticsearch с фильтрами

### Deploy
- [x] **DEPLOY-01**: Каждый из 3 сервисов (`api`, `messenger`, `web`) — отдельный Dokploy Application
- [x] **DEPLOY-02**: Subdomain на каждый: `api.shoptimal.holy-water.app`, `messenger.shoptimal.holy-water.app`, `shoptimal.holy-water.app`
- [ ] **DEPLOY-03**: На push в `dusty-icebreaker` Dokploy ребилдит автоматически (через GitLab OAuth provider или webhook)
- [ ] **DEPLOY-04**: Старые 8 Dokploy applications + infra compose удалены

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| CORE-01..08, DB-01..02, SEARCH-01..02, DEPLOY-01..04 | Phase 1 + Phase 2 | Pending |

## Out of Scope

- Реальные LLM-промпты и tool-use (заглушка)
- Реальная индексация товаров в Elasticsearch (заглушка)
- Платежи Stripe (заглушка)
- Auth с реальными сессиями (заглушка)
- Любая бизнес-логика — только скелет роутов с `TODO`
- Тесты (отложены)
