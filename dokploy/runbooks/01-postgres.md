# Runbook 01 — Provision Postgres on Dokploy

Prereq: Operator has admin access to https://dokploy.holy-water.app.

Spec source: `dokploy/databases/postgres.yaml`

## Steps

1. Open https://dokploy.holy-water.app
2. Click "Databases" in the left sidebar → "Create Database"
3. Fill in the form using values from `dokploy/databases/postgres.yaml`:
   - Name: `shoptimal-postgres`
   - Engine: Postgres
   - Version: 16
   - Database name: `shoptimal`
   - User: `shoptimal`
   - Password: click "Generate" — copy the generated password to a temporary
     secure note; you will paste it into every app's POSTGRES_URL in Plan 04
   - Expose externally: OFF (internal only)
4. Click "Create"
5. Wait until the service status shows "running" (≈30 seconds)
6. In the service's "Settings" → "Backups" tab:
   - Enable scheduled backups
   - Schedule: `0 3 * * *` (daily 03:00 UTC)
   - Retention: 7 days
7. Note the internal DNS alias Dokploy assigns. It MUST be `shoptimal-postgres`
   (matches what's in `apps/*/.env.example`). If Dokploy auto-prefixed the name,
   use the alias-override option to set it to exactly `shoptimal-postgres`.

## Verification

Use Dokploy's built-in psql shell (Database → Console) or SSH into the Dokploy
host and run from another container on the same network:

```
psql "postgresql://shoptimal:<GENERATED_PASSWORD>@shoptimal-postgres:5432/shoptimal" -c '\dt'
```

Expected: returns "Did not find any relations." (empty DB — schema migration happens in Task 3.)

## Save the password

Record the generated password as a Dokploy "shared secret" so Plan 04 can
paste it into each app's POSTGRES_URL env var without typing it 6 times.

Suggested secret name: `POSTGRES_PASSWORD`
Value: <generated password from step 3>

Then the POSTGRES_URL env var for each app becomes:
  postgresql://shoptimal:${POSTGRES_PASSWORD}@shoptimal-postgres:5432/shoptimal
