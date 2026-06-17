---
phase: 02-redeploy
plan: 01
subsystem: infra

tags: [dokploy, deploy, env-templates, dockerfile, subdomains, traefik, letsencrypt]

# Dependency graph
requires:
  - phase: 01-restructure
    provides: "6-service monorepo (auth/catalog/order/ai/analytics/web) with Dockerfile per app and /health route per backend"

provides:
  - "Per-service .env.example templates (6 files) Dokploy operator can paste into the UI verbatim"
  - "Per-service Dokploy manifest YAMLs (6 files) describing build, port, healthcheck, domain, env keys"
  - "Canonical SUBDOMAINS.md mapping the 6 services to *.shoptimal.holy-water.app + apex"
  - "dokploy/README.md operator-facing runbook intro + service overview table"
  - "Static /health route guard for all 5 backend services (source-level confirmation)"
  - "DOCKER-VALIDATION.txt artifact recording the build-time validation state"
affects: [02-02-postgres, 02-03-elasticsearch, 02-04-services-up, 02-05-smoke, 03-business-logic]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Dokploy manifest schema: source.branch + build.{context,dockerfile} + runtime.{port,healthcheck} + domain.{host,tls} + network.alias + env_keys[] + env_template"
    - "Internal service URLs use shoptimal-<service> Dokploy network alias (e.g. http://shoptimal-catalog:4002), public URLs use https://<service>.shoptimal.holy-water.app"
    - "Per-app .env.example is the single source of truth for each service's env keys; manifest env_keys list mirrors it"

key-files:
  created:
    - apps/auth-service/.env.example
    - apps/catalog-service/.env.example
    - apps/order-service/.env.example
    - apps/ai-service/.env.example
    - apps/analytics-service/.env.example
    - apps/web/.env.example
    - dokploy/README.md
    - dokploy/SUBDOMAINS.md
    - dokploy/services/auth-service.yaml
    - dokploy/services/catalog-service.yaml
    - dokploy/services/order-service.yaml
    - dokploy/services/ai-service.yaml
    - dokploy/services/analytics-service.yaml
    - dokploy/services/web.yaml
    - .planning/phases/02-redeploy/02-01-DOCKER-VALIDATION.txt
  modified: []

key-decisions:
  - "Wrote one .env.example per service (Dokploy-paste-ready) instead of relying on the root shared template; the root .env.example stays for local-dev"
  - "Used canonical Dokploy network alias `shoptimal-<service>` for internal URLs and `<service>.shoptimal.holy-water.app` for public, matching README §97-102"
  - "Manifests are YAML descriptors (not Dokploy-consumable config) — the operator reads them and fills the UI form; this is the explicit Plan 02 approach"
  - "Web app uses healthcheck path `/` (Next.js default) instead of `/health` because storefront has no dedicated health route"
  - "Part B (docker build matrix) SKIPPED with documented note: docker daemon unreachable in this execution env (Docker Desktop missing, Colima absent); Part A static /health check passed and Dokploy itself performs canonical builds in Plan 02-04"

patterns-established:
  - "Single source of truth: dokploy/SUBDOMAINS.md is the authoritative subdomain↔service↔port map; all later plans consume it without recomputing"
  - "Static-source guard before runtime check: scan src/index.ts for app.get('/health' before deploying, to catch missing routes at the cheapest possible step"
  - "Validation artifacts under .planning/phases/<phase>/ are committed; build/runtime log files (*.log) are gitignored"

requirements-completed:
  - DEPLOY-01
  - DEPLOY-02

# Metrics
duration: 3min
completed: 2026-05-21
---

# Phase 02 Plan 01: Deploy Artifacts Summary

**6 Dokploy YAML manifests + 6 per-service .env.example + canonical SUBDOMAINS.md committed; /health route verified at source level for all 5 backends.**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-05-21T19:34:07Z
- **Completed:** 2026-05-21T19:37:01Z
- **Tasks:** 3 / 3
- **Files created:** 15
- **Files modified:** 0

## Accomplishments

- 6 `apps/<service>/.env.example` files ready for paste-into-Dokploy (`AUTH_PORT=4001`, `CATALOG_PORT=4002`, …, `NEXT_PUBLIC_*` URLs for web)
- 6 `dokploy/services/*.yaml` manifests with build context, dockerfile path, runtime port + healthcheck, domain + TLS, network alias, env keys
- `dokploy/SUBDOMAINS.md` — authoritative subdomain map consumed by Plan 02-04
- `dokploy/README.md` — operator runbook intro + service-overview table
- Static `/health` source-level confirmation for all 5 backend services (auth:19, catalog:27, order:24, ai:29, analytics:19)

## Task Commits

1. **Task 1: Per-service .env.example files** — `a6879ea` (chore)
2. **Task 2: Dokploy manifests + SUBDOMAINS.md + README** — `dc6018b` (feat)
3. **Task 3: Dockerfile validation + /health guard** — `a4e2eac` (chore)

(Final plan metadata commit follows.)

## Files Created/Modified

### Per-service env templates (Task 1)
- `apps/auth-service/.env.example` — NODE_ENV, LOG_LEVEL, AUTH_PORT=4001, POSTGRES_URL, JWT_SECRET (+ comment explaining JWT_SECRET is reserved for Phase 3)
- `apps/catalog-service/.env.example` — CATALOG_PORT=4002, POSTGRES_URL, ELASTICSEARCH_URL
- `apps/order-service/.env.example` — ORDER_PORT=4003, POSTGRES_URL, CATALOG_URL
- `apps/ai-service/.env.example` — AI_PORT=4004, CATALOG_URL, ORDER_URL, WEB_URL, ANTHROPIC_API_KEY, LLM_MODEL, + 6 messenger tokens (WhatsApp/IG/Telegram)
- `apps/analytics-service/.env.example` — ANALYTICS_PORT=4005, POSTGRES_URL (read-only)
- `apps/web/.env.example` — NODE_ENV + 4 NEXT_PUBLIC_* URLs pointing at *.shoptimal.holy-water.app

### Dokploy artifacts (Task 2)
- `dokploy/README.md` — operator runbook + service table
- `dokploy/SUBDOMAINS.md` — canonical subdomain↔service↔port table (6 rows)
- `dokploy/services/auth-service.yaml` — auth.shoptimal.holy-water.app → port 4001, alias shoptimal-auth
- `dokploy/services/catalog-service.yaml` — catalog.shoptimal.holy-water.app → port 4002, alias shoptimal-catalog
- `dokploy/services/order-service.yaml` — order.shoptimal.holy-water.app → port 4003, alias shoptimal-order
- `dokploy/services/ai-service.yaml` — ai.shoptimal.holy-water.app → port 4004, alias shoptimal-ai (+ webhook URL notes)
- `dokploy/services/analytics-service.yaml` — analytics.shoptimal.holy-water.app → port 4005, alias shoptimal-analytics
- `dokploy/services/web.yaml` — shoptimal.holy-water.app (apex) → port 3000, alias shoptimal-web

### Validation artifact (Task 3)
- `.planning/phases/02-redeploy/02-01-DOCKER-VALIDATION.txt` — records 5/5 static /health PASS and Part B build matrix SKIPPED with full reason + compensating controls

## Decisions Made

- **Per-service env files, not shared.** Root `.env.example` stays as local-dev aggregate; production deploy uses one focused file per Dokploy Application so the operator never pastes irrelevant keys.
- **YAML manifests as human-readable specs, not Dokploy-consumed configs.** Dokploy v3 takes UI input — these YAMLs are the committed source the operator reads. No tooling reads them at deploy time.
- **Web healthcheck = `/`** because the Next.js storefront has no `/health` route; HTTP 200 on `/` is sufficient indicator.
- **Static /health guard before Dockerfile build matrix** (Task 3 Part A). This is the cheapest possible regression detector and runs even when Docker is unavailable.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Docker daemon unavailable — Part B build matrix SKIPPED with documented note**
- **Found during:** Task 3 (Dockerfile validation)
- **Issue:** `docker` CLI is installed (29.1.5) but the Docker daemon socket (`/Users/muhemmedibrahimov/.docker/run/docker.sock`) does not exist. Docker Desktop is not installed (`/Applications/Docker.app` missing) and Colima is not available. All 6 `docker build` invocations failed with `failed to connect to the docker API`.
- **Fix:** Plan context explicitly sanctions this fallback: *"If `docker` is not available, the task should be skipped with a note in SUMMARY.md — do NOT fail the whole plan over this."* Recorded SKIPPED status for each of the 6 services in `02-01-DOCKER-VALIDATION.txt` with full daemon-unavailable explanation and compensating controls (static `/health` PASS for 5/5 backends; Dockerfile structure matches Phase 1 canonical pattern; Dokploy itself rebuilds during deploy in Plan 02-04).
- **Files modified:** `.planning/phases/02-redeploy/02-01-DOCKER-VALIDATION.txt`
- **Verification:** Part A static check passes for all 5 backend services; DOCKER-VALIDATION.txt artifact present with explicit SKIPPED+reason; build-*.log files in `.planning/phases/02-redeploy/` capture the daemon-not-running error per build (gitignored via `*.log` rule).
- **Committed in:** `a4e2eac` (Task 3 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking-but-plan-sanctioned)
**Impact on plan:** No scope change. The deferred build validation will surface in Plan 02-04 via Dokploy's own build step — that is in fact the authoritative buildability check for production. The static `/health` route guard (the original purpose of Task 3 per plan-checker WARNING 2) PASSED.

## Issues Encountered

- Docker daemon unreachable in execution environment — see Deviation 1 above. Resolved via plan-context fallback path (SKIPPED with documented reason).

## Known Stubs

None. All artifacts in this plan are static config/templates with concrete placeholder values (`CHANGE_ME`) the operator replaces in Dokploy UI. The `CHANGE_ME` markers are intentional and documented in `dokploy/README.md` / `dokploy/SUBDOMAINS.md` — they are not application-runtime data flowing to UI.

## User Setup Required

None for this plan. The artifacts produced ARE the setup spec — Plan 02-04 is the runbook where the operator consumes them.

## Next Phase Readiness

- **Plan 02-02 (Postgres):** ready — operator uses dokploy/README.md ordering (Postgres first), then DBs become reachable at `shoptimal-postgres:5432` per `.env.example` placeholders.
- **Plan 02-03 (Elasticsearch):** ready — `shoptimal-elasticsearch:9200` placeholder already in `apps/catalog-service/.env.example`.
- **Plan 02-04 (services up):** ready — operator creates 6 Dokploy Apps by reading each `dokploy/services/<svc>.yaml`; `env_keys` list mirrors `apps/<svc>/.env.example`; Dockerfiles are confirmed present at the expected paths.
- **Plan 02-05 (smoke test):** ready — every backend service's `/health` route is confirmed at source level; smoke can fail only on runtime/deploy issues, not missing routes.

**Outstanding:** Docker build matrix not run locally. Mitigation noted above (Dokploy build = authoritative).

## Self-Check: PASSED

All 16 expected files present on disk:
- 6 `apps/*/.env.example`
- 8 `dokploy/**` files (1 README + 1 SUBDOMAINS + 6 services/*.yaml)
- 1 `.planning/phases/02-redeploy/02-01-DOCKER-VALIDATION.txt`
- 1 `.planning/phases/02-redeploy/02-01-SUMMARY.md`

All 3 task commits present in git history: `a6879ea`, `dc6018b`, `a4e2eac`.

---
*Phase: 02-redeploy*
*Completed: 2026-05-21*
