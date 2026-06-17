# Architecture

## Goal

AI-агент продаёт товары через WhatsApp/IG/TG. Компания регистрируется → добавляет товары → витрина + страница товара. Покупатель пишет в чат → агент находит товар через Elasticsearch → присылает ссылку с кнопкой «купить в один клик».

## Топология (6 сервисов)

```
              customer (web + messengers)
                       │
       ┌───────────────┼─────────────────────────┐
       ▼               ▼                         ▼
     web         ai-service              direct API consumers
   (Next.js)   (LLM + WA/IG/TG)
       │              │                         │
       │              │ HTTP                    │
       │              ▼                         │
       │     ┌────────┴────────┐                │
       │     │                 │                │
       ▼     ▼                 ▼                ▼
  auth   catalog            order        analytics
       (Postgres)        (Postgres)     (Postgres ro)
              │
              ▼
       Elasticsearch
```

## Ответственность сервисов

| Сервис | Stack | Ответственность | Inter-service deps |
|--------|-------|-----------------|---------------------|
| **auth-service** | Express + Prisma + bcrypt | Регистрация, login, JWT issue/refresh | Postgres |
| **catalog-service** | Express + Prisma + Elasticsearch | Companies, products + variants, categories, поиск через ES | Postgres + ES |
| **order-service** | Express + Prisma + axios | Заказы, one-click buy, статусы. Дёргает catalog для product details. | Postgres + catalog |
| **ai-service** | Express + Anthropic SDK + axios | Webhook'и WA/IG/TG, LLM-агент Claude. Сам принимает webhook'и (отдельного messenger сервиса нет). Дёргает catalog/search. | catalog, отправка обратно в WA/IG/TG |
| **analytics-service** | Express + Prisma (read-only) | Дашборды для компании: KPI, low-stock, top-products | Postgres |
| **web** | Next.js 15 | Витрина `/[company]`, страница товара `/[company]/products/[id]`, dashboard для компании | все backend сервисы через HTTP |

## БД

**Postgres** — единственная реляционная БД. Все 5 backend сервисов делят одну схему через `@shoptimal/db-postgres`:

- `Company`, `User`, `Category`
- `Product` + `ProductVariant` (вариативные товары: цвет/размер)
- `Order` + `OrderItem`
- `Product.attributes Json` для простых фильтров (цвет/бренд)

**Elasticsearch** — индекс товаров. Используется только `catalog-service`:

- На `POST /products` и `PATCH /products/:id` (TODO phase-2) catalog индексирует товар в ES
- Запросы фильтрации/поиска через `POST /search/products`

## Inter-service communication

HTTP. Без брокеров событий. Каждый сервис на `dokploy-network` имеет стабильный DNS-алиас:

| Caller | Callee | Endpoint | When |
|--------|--------|----------|------|
| `ai-service` | `catalog-service` | `POST /search/products` | На каждый incoming message |
| `order-service` | `catalog-service` | `GET /products/:id` | При создании заказа |
| `web` | `auth-service` | `POST /login` etc. | Авторизация в UI |
| `web` | `catalog-service` | `GET /products?companyId=...` | Витрина |
| `web` | `order-service` | `POST /` | One-click buy |
| `web` | `analytics-service` | `GET /dashboard/:companyId/summary` | Dashboard |

## Что выкинули и почему

| Выкинули | Замена | Причина |
|----------|--------|---------|
| RabbitMQ | прямой HTTP | Нет ивент-флоу масштаба; меньше движущихся частей |
| MongoDB | Postgres (jsonb) | Одна БД — проще операции |
| pgvector | Elasticsearch | Для e-commerce фильтров ES стандарт |
| API gateway | Каждый сервис экспонит свой subdomain | Прямой Traefik routing проще |
| Отдельный messenger-service | Объединён в `ai-service` | Webhook → агент — это один логический поток, нет смысла разделять |
| Отдельный notification-service | Отложено | Добавим если понадобится email/push |
| Все 8 старых сервисов разом | 6 новых | Меньше движущихся частей при том же функционале |

## Deploy

Через Dokploy. Каждый сервис — отдельный Application с auto-deploy на push:

| App | Subdomain | Port |
|-----|-----------|------|
| `shoptimal-auth` | `auth.shoptimal.holy-water.app` | 4001 |
| `shoptimal-catalog` | `catalog.shoptimal.holy-water.app` | 4002 |
| `shoptimal-order` | `order.shoptimal.holy-water.app` | 4003 |
| `shoptimal-ai` | `ai.shoptimal.holy-water.app` | 4004 |
| `shoptimal-analytics` | `analytics.shoptimal.holy-water.app` | 4005 |
| `shoptimal-web` | `shoptimal.holy-water.app` | 3000 |

Postgres и Elasticsearch — отдельные Dokploy DB сервисы (`shoptimal-postgres`, `shoptimal-elasticsearch`).
