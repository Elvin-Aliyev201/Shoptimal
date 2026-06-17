# Dokploy deploy manifests

Each file in `services/` corresponds to one Dokploy Application. The operator
pastes the values into the Dokploy UI when creating the app. These files are
NOT consumed by Dokploy directly — they exist as the human-readable spec.

## Order of operations (Phase 2)

1. Create Postgres DB service (see Plan 02-02)
2. Create Elasticsearch service (see Plan 02-03)
3. Create the 6 applications below in any order (Plan 02-04)
4. Smoke-test all /health endpoints (Plan 02-05)

## Services

See `SUBDOMAINS.md` for the subdomain↔port↔service table.

| App | Subdomain | Internal port | DB? | ES? |
| --- | --- | --- | --- | --- |
| auth-service | auth.shoptimal.holy-water.app | 4001 | yes | no |
| catalog-service | catalog.shoptimal.holy-water.app | 4002 | yes | yes |
| order-service | order.shoptimal.holy-water.app | 4003 | yes | no |
| ai-service | ai.shoptimal.holy-water.app | 4004 | no | no |
| analytics-service | analytics.shoptimal.holy-water.app | 4005 | yes (read-only) | no |
| web | shoptimal.shoptimal.holy-water.app (apex) | 3000 | no | no |

## Branch

All apps deploy from branch `dusty-icebreaker` of the GitLab repo connected
in Dokploy. Auto-deploy on push is wired in Plan 02-04.
