#!/usr/bin/env bash
# Phase 2 Elasticsearch smoke test.
#
# Validates BOTH:
#   1. ES cluster is up at the configured internal/external URL
#   2. catalog-service /search/products endpoint can be hit publicly
#
# Usage:
#   ES_URL='http://shoptimal-elasticsearch:9200' \
#   CATALOG_URL='https://catalog.shoptimal.holy-water.app' \
#     ./scripts/smoke-elasticsearch.sh

set -euo pipefail

: "${ES_URL:=http://shoptimal-elasticsearch:9200}"
: "${CATALOG_URL:=https://catalog.shoptimal.holy-water.app}"

echo "==> 1. Direct ES cluster health: $ES_URL"
HEALTH=$(curl -sf "$ES_URL/_cluster/health" || { echo "FAIL: cannot reach $ES_URL"; exit 1; })
STATUS=$(echo "$HEALTH" | grep -oE '"status":"[a-z]+"' | cut -d'"' -f4)
if [[ "$STATUS" != "green" && "$STATUS" != "yellow" ]]; then
  echo "FAIL: ES status=$STATUS (expected green or yellow)"; exit 1
fi
echo "  ES status: $STATUS — OK"

echo "==> 2. ES version"
VERSION=$(curl -sf "$ES_URL/" | grep -oE '"number":"[0-9.]+"' | head -1 | cut -d'"' -f4)
echo "  ES version: $VERSION"
[[ "$VERSION" == 8.* ]] || { echo "FAIL: expected ES 8.x, got $VERSION"; exit 1; }

echo "==> 3. catalog-service /search/products reachability"
BODY='{"q":"smoke-test","filters":{}}'
HTTP_CODE=$(curl -sk -o /tmp/catalog-search.json -w '%{http_code}' \
  -X POST "$CATALOG_URL/search/products" \
  -H 'content-type: application/json' \
  --data "$BODY")
echo "  $CATALOG_URL/search/products → HTTP $HTTP_CODE"
# Skeleton phase: route may return 200 with [] OR 501 with {todo}. Either proves the route exists.
if [[ "$HTTP_CODE" != "200" && "$HTTP_CODE" != "501" ]]; then
  echo "FAIL: expected 200 or 501 from /search/products, got $HTTP_CODE"; exit 1
fi

echo "==> 4. catalog-service /health"
curl -sf "$CATALOG_URL/health" | grep -q '"ok":true' || {
  echo "FAIL: $CATALOG_URL/health did not return ok:true"; exit 1
}
echo "  catalog /health — OK"

echo
echo "Smoke test PASSED."
