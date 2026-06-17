# Subdomain map — Phase 2

Apex domain: `shoptimal.holy-water.app` (managed by Dokploy / Traefik / Let's Encrypt)

| Subdomain | Service | Internal port | TLS |
| --- | --- | --- | --- |
| auth.shoptimal.holy-water.app | auth-service | 4001 | yes |
| catalog.shoptimal.holy-water.app | catalog-service | 4002 | yes |
| order.shoptimal.holy-water.app | order-service | 4003 | yes |
| ai.shoptimal.holy-water.app | ai-service | 4004 | yes |
| analytics.shoptimal.holy-water.app | analytics-service | 4005 | yes |
| shoptimal.holy-water.app | web (apex) | 3000 | yes |

DNS: each subdomain must have an A or CNAME record pointing at the Dokploy
server's public IP. Dokploy + Traefik handle Let's Encrypt cert issuance
automatically once the domain is added in the application's "Domains" tab.
