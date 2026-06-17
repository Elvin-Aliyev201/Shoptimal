---
plan: 02-03-elasticsearch
phase: 02-redeploy
status: complete
completed: 2026-05-21
requirements: [SEARCH-01, SEARCH-02]
---

# Plan 02-03 — Elasticsearch Provisioning (SUMMARY)

## What was built

1. `dokploy/databases/elasticsearch.yaml` — Dokploy service manifest spec
2. `dokploy/runbooks/02-elasticsearch.md` — operator runbook
3. `scripts/smoke-elasticsearch.sh` — smoke-test script for `_cluster/health` + `/search/products`
4. **Live Elasticsearch 8.15 instance** created in Dokploy project `Shoptimal` via `dokploy compose create` + `dokploy compose deploy`

## Live deployment

See `.planning/phases/02-redeploy/DEPLOYED.md` for full details.

- composeId: `TMF63Y67dxWPeYu3Hdy39`
- Internal alias: `shoptimal-elasticsearch:9200` (set via explicit `container_name` + network alias in compose)
- Image: `docker.elastic.co/elasticsearch/elasticsearch:8.15.0`
- xpack.security: disabled (per spec for internal-only)
- Status: `done` (running)

## Catalog-service wiring (SEARCH-02)

`apps/catalog-service/src/index.ts:17` already defaults `ELASTICSEARCH_URL=http://shoptimal-elasticsearch:9200` — matches the live alias exactly. No code change required. End-to-end verification deferred to Plan 02-04 deploy + Plan 02-05 smoke.

## Deviations

- **Provisioning method**: Dokploy CLI has no native `elasticsearch` command. Used `dokploy compose create` with raw docker-compose source. Explicit `container_name: shoptimal-elasticsearch` and network alias on `dokploy-network` preserve the expected hostname.
- **Plan checkpoint** ("operator clicks in Dokploy UI") was completed via `dokploy compose deploy` instead — same effect.

## Requirements addressed

- [x] **SEARCH-01**: Elasticsearch deployed as separate Dokploy service
- [x] **SEARCH-02**: catalog-service env already wires `ELASTICSEARCH_URL` to the live alias

## Commits

- `5c5beb7` — feat(02-redeploy-03): add Elasticsearch Dokploy manifest
- `bdcd2c1` — docs(02-redeploy-03): add Elasticsearch Dokploy runbook
- `51d7f15` — feat(02-redeploy-03): add Elasticsearch + catalog smoke-test script
- + this commit: live deploy + summary
