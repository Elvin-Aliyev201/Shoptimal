-- Catalog v2: tree categories + typed attributes + variant pricing v2 + images

-- CreateEnum
CREATE TYPE "AttributeType" AS ENUM ('string', 'number', 'enum', 'boolean');

-- ─────────── Category: parent tree + ordering + updatedAt ───────────
ALTER TABLE "Category"
  ADD COLUMN "parentId"  UUID,
  ADD COLUMN "position"  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Category"
  ADD CONSTRAINT "Category_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "Category"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Category_companyId_parentId_idx" ON "Category"("companyId", "parentId");

-- Category -> Company FK with cascade
ALTER TABLE "Category"
  ADD CONSTRAINT "Category_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────── Attribute (global per company) ───────────
CREATE TABLE "Attribute" (
  "id"        UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "key"       TEXT NOT NULL,
  "label"     TEXT NOT NULL,
  "type"      "AttributeType" NOT NULL,
  "unit"      TEXT,
  "options"   TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Attribute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Attribute_companyId_key_key" ON "Attribute"("companyId", "key");
CREATE INDEX "Attribute_companyId_idx" ON "Attribute"("companyId");

ALTER TABLE "Attribute"
  ADD CONSTRAINT "Attribute_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────── CategoryAttribute (M:N + config) ───────────
CREATE TABLE "CategoryAttribute" (
  "categoryId"      UUID NOT NULL,
  "attributeId"     UUID NOT NULL,
  "isRequired"      BOOLEAN NOT NULL DEFAULT false,
  "isFilterable"    BOOLEAN NOT NULL DEFAULT true,
  "isVariationAxis" BOOLEAN NOT NULL DEFAULT false,
  "displayOrder"    INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CategoryAttribute_pkey" PRIMARY KEY ("categoryId", "attributeId")
);

CREATE INDEX "CategoryAttribute_attributeId_idx" ON "CategoryAttribute"("attributeId");

ALTER TABLE "CategoryAttribute"
  ADD CONSTRAINT "CategoryAttribute_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "Category"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CategoryAttribute"
  ADD CONSTRAINT "CategoryAttribute_attributeId_fkey"
  FOREIGN KEY ("attributeId") REFERENCES "Attribute"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────── Product: slug, brand, hasVariants, variationAxes ───────────
ALTER TABLE "Product"
  ADD COLUMN "slug"          TEXT,
  ADD COLUMN "brand"         TEXT,
  ADD COLUMN "hasVariants"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "variationAxes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Backfill slug for existing rows (slugify name, append short id suffix to dedupe)
UPDATE "Product"
SET "slug" = (
  LOWER(REGEXP_REPLACE(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'), '^-+|-+$', '', 'g'))
  || '-' || SUBSTRING("id"::text FROM 1 FOR 6)
);

ALTER TABLE "Product" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "Product_companyId_slug_key" ON "Product"("companyId", "slug");
CREATE INDEX "Product_companyId_brand_idx" ON "Product"("companyId", "brand");

-- ─────────── ProductImage (extract from Product.images string[]) ───────────
CREATE TABLE "ProductImage" (
  "id"        UUID NOT NULL,
  "productId" UUID NOT NULL,
  "url"       TEXT NOT NULL,
  "key"       TEXT NOT NULL,
  "altText"   TEXT,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "position"  INTEGER NOT NULL DEFAULT 0,
  "width"     INTEGER,
  "height"    INTEGER,
  CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProductImage_productId_idx" ON "ProductImage"("productId");

ALTER TABLE "ProductImage"
  ADD CONSTRAINT "ProductImage_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy existing image URLs into ProductImage rows
INSERT INTO "ProductImage" ("id", "productId", "url", "key", "isPrimary", "position")
SELECT
  gen_random_uuid(),
  p."id",
  img,
  img,  -- key = url for legacy imports; storage-service uploads will use real keys
  (ord = 1),
  ord - 1
FROM "Product" p
CROSS JOIN LATERAL unnest(p."images") WITH ORDINALITY AS t(img, ord)
WHERE array_length(p."images", 1) IS NOT NULL;

-- Drop legacy images column
ALTER TABLE "Product" DROP COLUMN "images";

-- ─────────── ProductAttribute (typed values) ───────────
CREATE TABLE "ProductAttribute" (
  "productId"   UUID NOT NULL,
  "attributeId" UUID NOT NULL,
  "valueString" TEXT,
  "valueNumber" DOUBLE PRECISION,
  "valueBool"   BOOLEAN,
  CONSTRAINT "ProductAttribute_pkey" PRIMARY KEY ("productId", "attributeId")
);

CREATE INDEX "ProductAttribute_attributeId_valueString_idx" ON "ProductAttribute"("attributeId", "valueString");
CREATE INDEX "ProductAttribute_attributeId_valueNumber_idx" ON "ProductAttribute"("attributeId", "valueNumber");

ALTER TABLE "ProductAttribute"
  ADD CONSTRAINT "ProductAttribute_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductAttribute"
  ADD CONSTRAINT "ProductAttribute_attributeId_fkey"
  FOREIGN KEY ("attributeId") REFERENCES "Attribute"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────── ProductVariant: price v2 (NOT NULL + currency + flags + audit) ───────────
-- Add new columns first
ALTER TABLE "ProductVariant"
  ADD COLUMN "priceAmount"   INTEGER,
  ADD COLUMN "priceCurrency" CHAR(3),
  ADD COLUMN "options"       JSONB DEFAULT '{}',
  ADD COLUMN "isActive"      BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "position"      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill from old columns
UPDATE "ProductVariant" v
SET
  "priceAmount"   = COALESCE(v."price", p."priceAmount"),
  "priceCurrency" = p."priceCurrency",
  "options"       = v."attributes"
FROM "Product" p
WHERE v."productId" = p."id";

-- Lock-in NOT NULL
ALTER TABLE "ProductVariant" ALTER COLUMN "priceAmount" SET NOT NULL;
ALTER TABLE "ProductVariant" ALTER COLUMN "priceCurrency" SET NOT NULL;
ALTER TABLE "ProductVariant" ALTER COLUMN "options" SET NOT NULL;

-- Drop legacy columns
ALTER TABLE "ProductVariant" DROP COLUMN "price";
ALTER TABLE "ProductVariant" DROP COLUMN "attributes";

CREATE INDEX "ProductVariant_productId_idx" ON "ProductVariant"("productId");

-- ─────────── VariantImage ───────────
CREATE TABLE "VariantImage" (
  "id"        UUID NOT NULL,
  "variantId" UUID NOT NULL,
  "url"       TEXT NOT NULL,
  "key"       TEXT NOT NULL,
  "altText"   TEXT,
  "position"  INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "VariantImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VariantImage_variantId_idx" ON "VariantImage"("variantId");

ALTER TABLE "VariantImage"
  ADD CONSTRAINT "VariantImage_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────── ProductCategory: explicit category index ───────────
CREATE INDEX "ProductCategory_categoryId_idx" ON "ProductCategory"("categoryId");
