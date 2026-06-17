# Shoptimal

AI-commerce платформа. Компании регистрируются, добавляют товары, и продают через мессенджеры (WhatsApp / Instagram / Telegram). Покупатель пишет в чат → AI-агент понимает запрос → ищет товар через Elasticsearch → отправляет ссылку на страницу товара с кнопкой «купить в один клик».

## Архитектура (6 сервисов)

```
                                       customer
              ┌─────────────────────────────┬──────────────────────┐
              ▼                             ▼                      ▼
            web (Next.js)         WhatsApp/IG/TG           direct web purchase
        витрина + товар                    │                       │
              │                            ▼                       │
              │              ┌──────────────────────┐               │
              │              │     ai-service        │  webhook'и +  │
              │              │   (LLM + webhooks)    │  агент Claude │
              │              └─────┬─────────────────┘               │
              │                    │ HTTP                            │
              │                    │                                 │
              ├──────────┬─────────┴────────┬─────────────┬──────────┘
              ▼          ▼                  ▼             ▼
       auth-service  catalog-service   order-service  analytics-service
       JWT, users    products+ES       заказы         dashboards
              │          │                  │             │
              └──────────┴─────────┬────────┴─────────────┘
                                   │
                       ┌───────────┴───────────┐
                       ▼                       ▼
                    Postgres             Elasticsearch
```

6 микросервисов, 2 БД (Postgres + Elasticsearch). Без RabbitMQ, без Mongo, без pgvector. Сервисы общаются HTTP напрямую.

## Структура

```
shoptimal/
├── apps/
│   ├── auth-service/        # JWT, регистрация, login (Postgres)
│   ├── catalog-service/     # Компании, товары + варианты, категории, Elasticsearch search
│   ├── order-service/       # Заказы, one-click buy
│   ├── ai-service/          # LLM-агент Claude + webhook'и WA/IG/TG (всё в одном)
│   ├── analytics-service/   # Дашборды (KPI, low-stock, top products)
│   └── web/                 # Next.js 15: storefront + product page + dashboard
│
├── packages/
│   ├── shared-types/  shared-config/  shared-logger/  shared-auth/  shared-errors/
│   ├── db-postgres/         # Prisma schema (Company, User, Product, ProductVariant, Order)
│   ├── ui/                  # shared React (shadcn-based)
│   ├── tsconfig/            # presets
│   └── eslint-config/
│
├── .planning/               # GSD планирование
├── docs/                    # architecture.md, api-contracts.md
└── infra/                   # docker-compose.yml для локала
```

## Quick start

```bash
pnpm install
cp .env.example .env

pnpm docker:up               # Postgres + Elasticsearch
pnpm dev                     # все 6 сервисов через turbo
```

После старта:
- auth: <http://localhost:4001/health> · <http://localhost:4001/docs>
- catalog: <http://localhost:4002/health> · <http://localhost:4002/docs>
- order: <http://localhost:4003/health> · <http://localhost:4003/docs>
- ai: <http://localhost:4004/health> · <http://localhost:4004/docs>
- analytics: <http://localhost:4005/health> · <http://localhost:4005/docs>
- web: <http://localhost:3000>

## Прод

Деплоится на Dokploy (<https://dokploy.holy-water.app>):

| Сервис | URL |
| --- | --- |
| `web` (storefront) | <https://shoptimal.holy-water.app> |
| `auth-service` | <https://auth.shoptimal.holy-water.app> |
| `catalog-service` | <https://catalog.shoptimal.holy-water.app> |
| `order-service` | <https://order.shoptimal.holy-water.app> |
| `ai-service` | <https://ai.shoptimal.holy-water.app> |
| `analytics-service` | <https://analytics.shoptimal.holy-water.app> |
| Postgres | внутренний `shoptimal-postgres:5432` |
| Elasticsearch | внутренний `shoptimal-elasticsearch:9200` |

## Текущее состояние (skeleton)

Все роуты возвращают `501 + { todo: 'phase-2' }`. Бизнес-логики нет — только структура, Dockerfiles, деплой. Разработчики заполняют роуты не споря об архитектуре.

## Inter-service вызовы

- `ai-service` → `catalog-service` (`/search/products`) — найти товар по запросу из мессенджера
- `order-service` → `catalog-service` (`/products/:id`) — получить детали при создании заказа
- `web` → все backend сервисы — каждый под своим subdomain
- `analytics-service` → Postgres напрямую (read-only)

Сетевые алиасы внутри Dokploy: `shoptimal-auth`, `shoptimal-catalog`, `shoptimal-order`, `shoptimal-ai`, `shoptimal-analytics`, `shoptimal-postgres`, `shoptimal-elasticsearch`.

## Стек

| Слой | Tech |
| --- | --- |
| Frontend | Next.js 15 (App Router), Tailwind |
| Backend | Node 20, Express, TypeScript, tsx runtime |
| ORM | Prisma |
| БД | Postgres 16 |
| Поиск | Elasticsearch 8 |
| LLM | Anthropic Claude (SDK в `ai-service`) |
| Build | Turborepo + pnpm workspaces |
| Deploy | Dokploy (Traefik + Let's Encrypt) |

## Команда

**Frontend:** Muhammad Ibrahimov, Farid Mustafayev
**Backend:** Hazrat Musa, Kanan Rzayev, Elvin Aliyev, Farid Mustafayev
