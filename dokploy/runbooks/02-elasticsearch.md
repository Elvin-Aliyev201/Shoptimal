# Runbook 02 — Provision Elasticsearch on Dokploy

Prereq: Operator has admin access to https://dokploy.holy-water.app.

Spec source: `dokploy/databases/elasticsearch.yaml`

## Steps

Dokploy may not list Elasticsearch as a first-class engine. If it doesn't,
create it as a generic "Application" with a custom image.

### Path A — Dokploy has built-in Elasticsearch

1. https://dokploy.holy-water.app → "Databases" → "Create Database"
2. Engine: Elasticsearch
3. Version: 8.15.0
4. Name: `shoptimal-elasticsearch`
5. Skip auth (Phase 2 is skeleton; security comes later)
6. Expose externally: OFF
7. Create.

### Path B — generic Application with custom image

1. "Applications" → "Create Application"
2. Name: `shoptimal-elasticsearch`
3. Source: Docker image
   - Image: `docker.elastic.co/elasticsearch/elasticsearch:8.15.0`
4. Environment variables:
   - `discovery.type` = `single-node`
   - `xpack.security.enabled` = `false`
   - `ES_JAVA_OPTS` = `-Xms512m -Xmx512m`
5. Port: 9200 (internal only — do NOT add a public domain)
6. Volume: mount `shoptimal-esdata` → `/usr/share/elasticsearch/data` (persists indices across restarts)
7. Network alias: `shoptimal-elasticsearch`
8. Create + deploy.

## Verification

From any container on the Dokploy network (e.g., open a shell on an already-running
Dokploy app, or use Dokploy's exec UI):

```
curl -sf http://shoptimal-elasticsearch:9200/_cluster/health | jq .status
```

Expected output: `"green"` or `"yellow"` (yellow is fine for single-node — replicas unassigned).

Also confirm the version:
```
curl -sf http://shoptimal-elasticsearch:9200/ | jq .version.number
```
Expected: `"8.15.0"`.

## DNS gotcha

Dokploy may auto-prefix service names. Confirm the internal alias is EXACTLY
`shoptimal-elasticsearch` (no prefix/suffix). If you can't override the alias,
update `apps/catalog-service/.env.example` ELASTICSEARCH_URL and the Plan 04
env-var values to use whatever alias Dokploy actually assigned — but commit
that change so it stays in sync.
