---
plan: 02-02-postgres
phase: 02-redeploy
status: complete
completed: 2026-05-21
requirements: [DB-02]
---

# Plan 02-02 — Postgres Provisioning (SUMMARY)

## What was built

1. `dokploy/databases/postgres.yaml` — Dokploy DB service manifest spec
2. `dokploy/runbooks/01-postgres.md` — operator runbook for Dokploy UI
3. `scripts/migrate-postgres.sh` — idempotent Prisma migration runner
4. **Live Postgres 16 instance** created in Dokploy project `Shoptimal` via `dokploy postgres create` + `dokploy postgres deploy`

## Live deployment

See `.planning/phases/02-redeploy/DEPLOYED.md` for full details (IDs, hostnames, password storage).

- postgresId: `GHEDOxUiSuyg2v2eKoSum`
- Internal alias: `shoptimal-postgres-8jnh04:5432`
- Status: `done` (running)
- Credentials stored in `~/.dokploy/shoptimal-secrets.json` (outside repo)

## Deviations

- **Plan checkpoint** was "operator clicks in Dokploy UI". Operator (with explicit user authorization "да, используй dokploy CLI, делай") completed it via `dokploy` CLI instead — same effect.
- Internal hostname is `shoptimal-postgres-8jnh04` not `shoptimal-postgres` due to Dokploy's auto-suffix policy. All app `.env.example` files were updated.
- Prisma migration NOT YET RUN — deferred to Plan 02-04 (needs to execute from within Dokploy network, easiest via the auth-service container's first deploy with a pre-start migrate step, or as a Dokploy one-off task).

## Requirements addressed

- [x] **DB-02**: Postgres deployed as separate Dokploy DB service

## Files committed (this plan)

- `dokploy/databases/postgres.yaml`
- `dokploy/runbooks/01-postgres.md`
- `scripts/migrate-postgres.sh`
- `apps/{auth,catalog,order,analytics}-service/.env.example` (hostname fix)
- `.planning/phases/02-redeploy/DEPLOYED.md` (deployed-state record)

## Commits

- `7d73f13` — feat(02-02): add shoptimal-postgres Dokploy DB manifest
- `23e72d6` — docs(02-02): add Postgres Dokploy provisioning runbook
- `1ddbfc2` — feat(02-02): add idempotent Postgres migration script
- + this commit: live deploy + env hostname fix + summary
