# API contracts (high level)

Два сервиса экспонят HTTP API: `api` (бизнес-логика) и `messenger` (мессенджеры). Web дёргает api. Все эндпоинты skeleton-ом возвращают `501 + {todo: "phase-2"}` — реальная имплементация в Phase 2.

## `api` — <https://api.shoptimal.holy-water.app>

Swagger: `/docs`. OpenAPI JSON: `/docs.json`.

### Auth

- `POST /auth/register` — { email, password, name, companyName? } → { user, token }
- `POST /auth/login` — { email, password } → { user, token }
- `POST /auth/refresh` — { refreshToken } → { token }
- `POST /auth/logout` — 204
- `GET /auth/me` — current session

### Companies

- `GET /companies` — list (admin)
- `POST /companies` — create
- `GET /companies/:slug` — public storefront data
- `PATCH /companies/:id` — update

### Products

- `GET /products?companyId=...` — list
- `POST /products` — create + index в ES
- `GET /products/:id` — get with variants
- `PATCH /products/:id` — update + reindex
- `DELETE /products/:id` — soft-delete

- `POST /products/:id/variants` — add variant
- `PATCH /products/:id/variants/:variantId` — update variant

### Orders

- `GET /orders?companyId=...` — list
- `POST /orders` — create (one-click buy: companyId, items, customerEmail/phone, shippingAddress)
- `GET /orders/:id` — detail
- `PATCH /orders/:id/status` — update status

### Search

- `POST /search/products` — { companyId, query, filters?, limit? } → { hits[] }
- `GET /search/ping` — ES liveness

## `messenger` — <https://messenger.shoptimal.holy-water.app>

Swagger: `/docs`.

### Webhooks (incoming)

- `GET/POST /webhooks/whatsapp` — Meta verify + events
- `GET/POST /webhooks/instagram` — Meta verify + events
- `POST /webhooks/telegram/:botToken` — TG updates

Каждый webhook нормализует payload → вызывает `agent/runner.handleIncoming` → агент дёргает `${API_URL}/search/products` и формирует ссылку на витрину.

### Outgoing

- `POST /send` — { channel, to, text } — отправка ответа клиенту

## Inter-service URL'ы

| От → к | URL (prod) |
|--------|------------|
| messenger → api | `http://shoptimal-api:4000` (внутри dokploy-network) |
| web → api | `https://api.shoptimal.holy-water.app` (через Traefik) |
| api → Elasticsearch | `http://shoptimal-elasticsearch:9200` |
| api → Postgres | `postgresql://shoptimal-postgres:5432/shoptimal` |
