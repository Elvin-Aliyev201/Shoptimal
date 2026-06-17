# Order Service

Express + TypeScript service for order creation and company-scoped order management.
This service owns order data in MongoDB through Mongoose and calls catalog-service
when creating orders.

## Required environment

```env
NODE_ENV=development
LOG_LEVEL=info
ORDER_PORT=4003
MONGODB_URI=mongodb://localhost:27017/shoptimal_orders
CATALOG_URL=http://localhost:4002
JWT_SECRET=dev-secret-12345
```

MongoDB must be running before the service starts. The current local
`infra/docker-compose.yml` does not start MongoDB, so run it separately.
If your local MongoDB requires authentication, include credentials and
`authSource` in `MONGODB_URI`.

`POST /` also requires catalog-service to be reachable at `CATALOG_URL` and the
request must reference a real product for the provided `companySlug`.

Protected endpoints require a bearer JWT signed with `JWT_SECRET`. The JWT must
include a `companyId`, and reads/updates are scoped to that company.

## Run locally

```powershell
$env:NODE_ENV='development'
$env:LOG_LEVEL='info'
$env:ORDER_PORT='4003'
$env:MONGODB_URI='mongodb://localhost:27017/shoptimal_orders'
$env:CATALOG_URL='http://localhost:4002'
$env:JWT_SECRET='dev-secret-12345'
corepack pnpm --filter @shoptimal/order-service dev
```

## Smoke checks

```powershell
Invoke-RestMethod http://localhost:4003/health
Invoke-RestMethod http://localhost:4003/docs.json
```

## Integration and contract tests

The integration and contract suites use a real MongoDB test database and an
in-process catalog-service stub. They never call production catalog-service.

Required:

- MongoDB reachable through `ORDER_SERVICE_TEST_MONGODB_URI`, or the default
  `mongodb://127.0.0.1:27017/shoptimal_order_service_test`.
- The Mongo database name must contain `test`; the suite refuses to run
  otherwise.

```powershell
$env:ORDER_SERVICE_TEST_MONGODB_URI='mongodb://127.0.0.1:27017/shoptimal_order_service_test'
corepack pnpm --filter @shoptimal/order-service test:integration
corepack pnpm --filter @shoptimal/order-service test:contract
```

## Manual endpoint checks

Create an order with real catalog values:

```powershell
$companySlug='REPLACE_COMPANY_SLUG'
$productRef='REPLACE_PRODUCT_SLUG_OR_ID'
$body = @{
  companySlug = $companySlug
  items = @(@{ productRef = $productRef; quantity = 1 })
  customer = @{ name = 'Dev Buyer'; email = 'buyer@example.com' }
  source = 'manual-test'
  shippingAddress = 'Baku, Azerbaijan'
} | ConvertTo-Json -Depth 10

$order = Invoke-RestMethod -Method Post -Uri http://localhost:4003/ -ContentType 'application/json' -Body $body
$orderId = $order.orderId
$companyId = $order.companyId
```

Generate a local company JWT:

```powershell
$env:JWT_SECRET='dev-secret-12345'
$token = corepack pnpm --filter @shoptimal/auth-service exec node -e "const jwt=require('jsonwebtoken'); console.log(jwt.sign({sub:'dev-user',email:'seller@example.com',userType:'company',companyId:process.argv[1]}, process.env.JWT_SECRET,{expiresIn:'1h'}))" $companyId
```

List, get, and update:

```powershell
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } 'http://localhost:4003/?limit=10'
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } "http://localhost:4003/$orderId"
Invoke-RestMethod -Method Patch -Headers @{ Authorization = "Bearer $token" } -Uri "http://localhost:4003/$orderId/status" -ContentType 'application/json' -Body '{"status":"confirmed"}'
```

## End-to-end integration verification

Phase 7 verification requires real services and real data. The repo seed script
is currently a stub, so use an existing active catalog product instead of
creating fake data in order-service.

Required:

- Credentialed `POSTGRES_URL` for catalog-service and catalog data discovery.
- Credentialed `MONGODB_URI` that can run commands against `shoptimal_orders`.
- catalog-service running at `http://localhost:4002`.
- order-service running at `http://localhost:4003`.
- Matching `JWT_SECRET` for the generated test JWT and order-service.

Discover one existing company/product:

```powershell
$env:POSTGRES_URL='postgresql://USER:PASSWORD@localhost:5432/shoptimal'
@'
import { PrismaClient } from './generated/client/index.js';
const prisma = new PrismaClient();
try {
  const product = await prisma.product.findFirst({
    where: { isActive: true },
    include: { company: true, variants: { where: { isActive: true }, take: 1 } },
  });
  console.log(JSON.stringify(product, null, 2));
} finally {
  await prisma.$disconnect();
}
'@ | corepack pnpm --filter @shoptimal/db-postgres exec node --input-type=module -
```

Use:

- `product.company.slug` as `companySlug`
- `product.slug` or `product.id` as `productRef`
- `product.variants[0].id` as `variantId` only when `product.hasVariants` is `true`
- `product.companyId` when generating the JWT

Verify Mongo persistence after creating an order:

```powershell
$env:MONGODB_URI='mongodb://USER:PASSWORD@localhost:27017/shoptimal_orders?authSource=admin'
$orderId='REPLACE_ORDER_ID'
@'
import mongoose from 'mongoose';
await mongoose.connect(process.env.MONGODB_URI);
const order = await mongoose.connection.db.collection('orders').findOne({ orderId: process.argv[1] });
console.log(JSON.stringify(order, null, 2));
await mongoose.disconnect();
'@ | corepack pnpm --filter @shoptimal/order-service exec node --input-type=module - $orderId
```
