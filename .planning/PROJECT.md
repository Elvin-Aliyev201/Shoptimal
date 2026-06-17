# Shoptimal — AI commerce platform

## What This Is

Платформа, где компании регистрируются и продают свои товары через мессенджеры (WhatsApp, Instagram, Telegram). Покупатель пишет в чат → AI понимает запрос → находит товар → отдаёт ссылку на страницу товара с кнопкой "купить в один клик". Также есть веб-витрина у каждой компании с фильтрами и поиском.

## Core Value

Покупатель в WhatsApp пишет "хочу красные кроссовки 42" → через 5 секунд получает ссылку на конкретный товар с возможностью купить.

## Architecture (6 services, no event bus)

Один монорепо, 6 сервисов. Сервисы общаются HTTP напрямую — без RabbitMQ.

| # | Service | Ответственность | Port |
|---|---------|-----------------|------|
| 1 | `auth-service` | Регистрация, login, JWT | 4001 |
| 2 | `catalog-service` | Компании, товары, варианты, категории, Elasticsearch search | 4002 |
| 3 | `order-service` | Заказы, "купить в один клик" (дёргает catalog) | 4003 |
| 4 | `ai-service` | LLM-агент + webhook'и WA/IG/TG (никакого отдельного messenger сервиса) | 4004 |
| 5 | `analytics-service` | Дашборды, low-stock, top products | 4005 |
| 6 | `web` (Next.js) | Витрина компании, страница товара, dashboard | 3000 |

**Инфраструктура (отдельные Dokploy DB services):**
- **Postgres** — единственная реляционная БД, без pgvector
- **Elasticsearch** — поиск товаров с фильтрами (используется catalog-service)

**Что выкинули:** gateway (каждый сервис экспонит свой subdomain через Traefik), отдельный messenger сервис (ai-service сам принимает webhook'и), notification-service (TODO позже), RabbitMQ, MongoDB, pgvector.

## What This Iteration Builds

Структура + деплой. Никакого бизнес-кода. Просто скелет, который разработчики наполнят. Цель:
- `pnpm dev` поднимает все 6 сервисов локально
- Каждый сервис деплоится на Dokploy через push в git
- Все `/health` отвечают 200
- Postgres + Elasticsearch стоят отдельными Dokploy DB services

## Out of Scope

- Pgvector / RAG (заменили на Elasticsearch)
- RabbitMQ / event bus
- MongoDB
- Stripe, платежи (заглушки)
- Реальная LLM-логика (заглушка для агента)
- Notification-service (на потом)
- Любые отдельные UI-компоненты сверх главной страницы + страницы товара

## Requirements

### Active

- [ ] **CORE-01..05**: 5 backend сервисов (auth, catalog, order, ai, analytics) — отдельные приложения, отдельные Dockerfile
- [ ] **CORE-06**: `web` (Next.js) — витрина + страница товара + dashboard
- [ ] **CORE-07**: Документация (README + docs) обновлена под новую структуру
- [ ] **CORE-08**: Старые 8 сервисов (auth-service ранний + catalog/order/gateway/messenger-gateway/ai-agent/analytics/notification старые) полностью удалены из git и из Dokploy
- [ ] **DB-01**: Prisma schema — Postgres only (Company, User, Product, ProductVariant, Order)
- [ ] **DB-02**: Postgres deployed как отдельный Dokploy DB service
- [ ] **SEARCH-01**: Elasticsearch deployed отдельным Dokploy service
- [ ] **DEPLOY-01**: Каждый из 6 сервисов — отдельный Dokploy Application
- [ ] **DEPLOY-02**: Subdomain на каждый: `{service}.shoptimal.holy-water.app` (api → `auth/catalog/order/ai/analytics`, web → корневой `shoptimal.holy-water.app`)
- [ ] **DEPLOY-03**: На push в `dusty-icebreaker` Dokploy ребилдит автоматически

### Out of Scope

- Бизнес-логика (только скелеты роутов с TODO)
- pgvector, RabbitMQ, Mongo — выкинуты полностью
- notification-service — будет позже когда понадобится

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| 6 сервисов (auth/catalog/order/ai/analytics/web) | Микросервисы по доменам, но без оверкилла | — Pending |
| ai-service совмещает агента и webhook'и | Webhook → агент → catalog — один сервис, меньше hop'ов | — Pending |
| Без gateway | Каждый сервис свой subdomain через Traefik (Dokploy native) | — Pending |
| Postgres single, без pgvector | Простая БД; поиск через Elasticsearch | — Pending |
| Без RabbitMQ | HTTP-вызовы между сервисами; убирает event-bus сложность | — Pending |
| Без notification-service | Отложили — добавим когда понадобится email/push | — Pending |

## Evolution

После каждой фазы — обновить requirements (validated / out of scope).

---
*Last updated: 2026-05-22 — 6-service layout decided*
