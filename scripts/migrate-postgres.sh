#!/usr/bin/env bash
# Migrate Postgres schema from packages/db-postgres/prisma/schema.prisma.
#
# Usage:
#   POSTGRES_URL='postgresql://...' ./scripts/migrate-postgres.sh
#
# Skeleton phase: no migrations/ folder exists, so we use `prisma db push` (idempotent).
# When real migrations land (Phase 3+), switch to `prisma migrate deploy`.

set -euo pipefail

if [[ -z "${POSTGRES_URL:-}" ]]; then
  echo "ERROR: POSTGRES_URL is not set." >&2
  echo "Example:" >&2
  echo "  POSTGRES_URL='postgresql://shoptimal:PWD@shoptimal-postgres:5432/shoptimal' $0" >&2
  exit 1
fi

cd "$(dirname "$0")/.."
echo "==> pnpm install (db-postgres only)"
pnpm install --filter @shoptimal/db-postgres --no-frozen-lockfile

echo "==> prisma db push against ${POSTGRES_URL%@*}@<redacted>"
POSTGRES_URL="$POSTGRES_URL" pnpm --filter @shoptimal/db-postgres exec prisma db push

echo "==> Migration complete."
