# Phase 1 — Restructure

**Goal:** Сжать монорепо из 8 микросервисов в 3 (`api`, `messenger`, `web`). Упростить shared-пакеты. Postgres-only. Скелет, без бизнес-логики.

**Approach:** Удаляем старое (auth/catalog/order/gateway/ai-agent/analytics/notification + shared-events + db-mongo). Создаём 2 новых Express-сервиса (`api`, `messenger`) с минимальной структурой роутов, Dockerfile, package.json. Упрощаем Prisma schema до 6 моделей. Подчищаем README и docs/.

---

## Plan 1.1 — Удалить старые сервисы и shared-пакеты

**Requirements:** CORE-08

**Tasks:**
1. Удалить директории:
   - `apps/auth-service`
   - `apps/catalog-service`
   - `apps/order-service`
   - `apps/gateway`
   - `apps/ai-agent-service`
   - `apps/analytics-service`
   - `apps/notification-service`
   - `apps/messenger-gateway` (заменим на `apps/messenger`)
   - `packages/shared-events`
   - `packages/shared-openapi` (без 8 сервисов он не нужен; Swagger переедет в `apps/api`)
   - `packages/db-mongo`
2. Удалить из `pnpm-workspace.yaml` ссылки если были (сейчас glob, не нужно)
3. Удалить старые dokploy compose-infra и compose.yml — будут заменены на новую раскладку в Phase 2

**Done when:**
- `ls apps/` показывает только `web/` (временно, дальше создадим api + messenger)
- `ls packages/` показывает только нужное

---

## Plan 1.2 — Создать `apps/api` (skeleton)

**Requirements:** CORE-01

**Tasks:**
1. `apps/api/package.json` — Express, Prisma, Elasticsearch client, tsx, shared-config/logger/auth/errors/types
2. `apps/api/tsconfig.json` — extends `@shoptimal/tsconfig/node-service`
3. `apps/api/src/index.ts` — Express bootstrap, /health, mount routers, errorHandler
4. `apps/api/src/routes/`:
   - `auth.ts` — /register, /login, /me (stub'ы, возвращают 501 + TODO)
   - `companies.ts` — CRUD (stub)
   - `products.ts` — CRUD + variants (stub)
   - `orders.ts` — create, list (stub)
   - `search.ts` — POST /search/products → Elasticsearch query (stub возвращает []; TODO интеграция)
5. `apps/api/src/openapi.ts` — OpenAPI spec для всех роутов
6. `apps/api/Dockerfile` — node:20-alpine + apk add openssl + pnpm install + prisma generate + tsx runtime

**Done when:**
- `pnpm --filter @shoptimal/api typecheck` проходит
- `docker build -f apps/api/Dockerfile .` собирает образ локально
- Каждый stub возвращает JSON `{ todo: 'phase-2' }` с кодом 501

---

## Plan 1.3 — Создать `apps/messenger` (skeleton)

**Requirements:** CORE-02

**Tasks:**
1. `apps/messenger/package.json` — Express, axios, @anthropic-ai/sdk, shared-*
2. `apps/messenger/tsconfig.json`
3. `apps/messenger/src/index.ts` — bootstrap, /health
4. `apps/messenger/src/adapters/whatsapp/router.ts` — webhook handlers (verify GET + POST, нормализация → вызов `api/search`)
5. `apps/messenger/src/adapters/instagram/router.ts` — то же
6. `apps/messenger/src/adapters/telegram/router.ts` — то же
7. `apps/messenger/src/agent/runner.ts` — stub LLM-агента: принимает text, дёргает `${API_URL}/search/products`, формирует ссылку на `${WEB_URL}/products/[id]`, возвращает строку
8. `apps/messenger/src/routes/send.ts` — POST /send (channel, to, text) — заглушка отправки
9. `apps/messenger/src/openapi.ts`
10. `apps/messenger/Dockerfile`

**Done when:**
- `pnpm --filter @shoptimal/messenger typecheck` проходит
- `docker build` собирает образ
- Все 3 webhook'а возвращают 200 OK на любой payload (заглушка)

---

## Plan 1.4 — Упростить Prisma schema

**Requirements:** DB-01

**Tasks:**
1. Переписать `packages/db-postgres/prisma/schema.prisma`:
   - Убрать `extensions = [pgvector]`
   - Убрать `binaryTargets` (хватит default)
   - Убрать модели: `MessengerAccount`, embedding-поле в Product
   - Оставить: `Company`, `User`, `Product`, `ProductVariant` (новая), `Category`, `Order`, `OrderItem`, `Payment`
   - В Product добавить `attributes Json` (для фильтров типа цвет/размер на товарах без вариантов)
   - В ProductVariant: `productId`, `sku`, `priceAmount`, `stock`, `attributes Json`
2. Переписать `packages/db-postgres/src/index.ts` — оставить минимальный экспорт `prisma` и Prisma типов
3. Удалить migrations/ если есть старые

**Done when:**
- Schema валиден: `pnpm --filter @shoptimal/db-postgres exec prisma validate`
- `prisma generate` работает в Alpine

---

## Plan 1.5 — Упростить `apps/web` под витрину

**Requirements:** CORE-03

**Tasks:**
1. Подчистить `apps/web/src/app/(dashboard)/*` — удалить `conversations`, `analytics`, `integrations` (не нужны для MVP). Оставить только `products`, `orders`, `companies` (управление со стороны компании).
2. Добавить публичные роуты:
   - `apps/web/src/app/[company]/page.tsx` — витрина компании (список товаров, фильтр)
   - `apps/web/src/app/[company]/products/[id]/page.tsx` — страница товара с кнопкой "купить в один клик"
3. `apps/web/src/lib/api-client.ts` — обновить под новый api URL (`NEXT_PUBLIC_API_URL`)
4. Все страницы — заглушки с `<div>TODO: phase-2</div>`
5. `apps/web/Dockerfile` оставить (он Next.js standalone)

**Done when:**
- `pnpm --filter @shoptimal/web typecheck` проходит
- `pnpm --filter @shoptimal/web build` собирает Next.js

---

## Plan 1.6 — Обновить документацию

**Requirements:** CORE-07

**Tasks:**
1. Переписать корневой `README.md`:
   - Новая структура (3 сервиса)
   - Стек: Postgres, Elasticsearch, без RabbitMQ/Mongo/pgvector
   - Quick start: `pnpm install && pnpm dev`
   - Архитектурная диаграмма в 5 строк ASCII
2. Подчистить `docs/architecture.md` — переписать под новую раскладку
3. Подчистить `docs/api-contracts.md` — оставить только `api` и `messenger` endpoint'ы
4. Удалить `apps/docs/` если он есть (Docusaurus сайт) — для скелета слишком жирно

**Done when:**
- README в корне отражает реальную структуру
- Любой новый разработчик прочитав README понимает что куда

---

## Verification (success criteria)

1. ✓ `apps/` = `api/`, `messenger/`, `web/`
2. ✓ `pnpm install && pnpm -r typecheck` зелёный
3. ✓ Каждый Dockerfile (`api`, `messenger`, `web`) собирает образ локально
4. ✓ README отражает новую структуру в первой странице

---

## Wave order (parallel hint)

- **Wave 1 (sequential):** Plan 1.1 (cleanup) — должно пройти первым
- **Wave 2 (parallel):** Plans 1.2, 1.3, 1.4, 1.5, 1.6 — независимы друг от друга после cleanup

---

## Notes

- Бизнес-кода НЕТ. Каждый роут — `res.status(501).json({ todo: 'phase-2' })`
- Cross-service вызовы (messenger → api) идут HTTP, без RabbitMQ
- Elasticsearch client инициализирован в `api` но `/search/products` возвращает `[]` со словом `TODO`
- Phase 2 займётся всем деплоем
