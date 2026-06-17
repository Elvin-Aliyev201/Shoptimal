import { catalogApi } from "./client";

export type AttributeType = "string" | "number" | "enum" | "boolean";

export interface Attribute {
  id: string;
  companyId: string;
  key: string;
  label: string;
  type: AttributeType;
  unit: string | null;
  options: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  companyId: string;
  parentId: string | null;
  name: string;
  slug: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

export interface InheritedAttribute {
  attribute: Attribute;
  isRequired: boolean;
  isFilterable: boolean;
  isVariationAxis: boolean;
  displayOrder: number;
  inheritedFrom: { id: string; name: string } | null;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  key: string;
  altText: string | null;
  isPrimary: boolean;
  position: number;
  width: number | null;
  height: number | null;
}

export interface VariantImage {
  id: string;
  variantId: string;
  url: string;
  key: string;
  altText: string | null;
  position: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  priceAmount: number;
  priceCurrency: string;
  stock: number;
  options: Record<string, string | number | boolean>;
  isActive: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
  images?: VariantImage[];
}

export interface ProductAttributeValue {
  productId: string;
  attributeId: string;
  valueString: string | null;
  valueNumber: number | null;
  valueBool: boolean | null;
  attribute: Attribute;
}

export interface Product {
  id: string;
  companyId: string;
  sku: string;
  slug: string;
  name: string;
  description: string;
  brand: string | null;
  priceAmount: number;
  priceCurrency: string;
  stock: number;
  hasVariants: boolean;
  variationAxes: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
  categories: Array<{ productId: string; categoryId: string; category: Category }>;
  images: ProductImage[];
  productAttributes: ProductAttributeValue[];
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProductAttributeInput {
  attributeId: string;
  value: string | number | boolean | null;
}

export interface ProductInput {
  sku: string;
  slug?: string;
  name: string;
  description?: string;
  brand?: string | null;
  priceAmount: number;
  priceCurrency?: string;
  stock?: number;
  hasVariants?: boolean;
  variationAxes?: string[];
  isActive?: boolean;
  categoryIds?: string[];
  productAttributes?: ProductAttributeInput[];
}

export interface VariantInput {
  sku: string;
  priceAmount: number;
  priceCurrency?: string;
  stock?: number;
  options?: Record<string, string | number | boolean>;
  isActive?: boolean;
  position?: number;
}

export interface SearchRequest {
  companyId?: string;
  companySlug?: string;
  q?: string;
  filters?: {
    categoryId?: string | string[];
    categorySlug?: string;
    brand?: string | string[];
    priceMin?: number;
    priceMax?: number;
    attributes?: Record<string, string | string[] | number | number[]>;
    inStock?: boolean;
    isActive?: boolean;
    includeSubcategories?: boolean;
  };
  sort?: "relevance" | "price_asc" | "price_desc" | "newest";
  limit?: number;
  offset?: number;
}

export interface SearchResponse {
  items: Array<{
    id: string;
    companyId: string;
    companySlug: string;
    sku: string;
    slug: string;
    name: string;
    description: string;
    brand: string | null;
    priceAmount: number;
    priceCurrency: string;
    stock: number;
    isActive: boolean;
    hasVariants: boolean;
    imageUrl: string | null;
    attributes: Record<string, unknown>;
    variantOptions: Record<string, string[]>;
    categoryIds: string[];
  }>;
  total: number;
  facets: {
    brands: Array<{ value: string; count: number }>;
    categories: Array<{ id: string; count: number }>;
    priceRange: { min: number | null; max: number | null };
  };
}

export const catalog = {
  // ── Products
  listProducts: (
    params: {
      q?: string;
      categoryId?: string;
      brand?: string;
      isActive?: boolean;
      limit?: number;
      offset?: number;
    } = {},
  ) =>
    catalogApi
      .get<ProductListResponse>("/products", { params })
      .then((r) => r.data),

  getProduct: (id: string) =>
    catalogApi.get<Product>(`/products/${id}`).then((r) => r.data),

  createProduct: (data: ProductInput) =>
    catalogApi.post<Product>("/products", data).then((r) => r.data),

  updateProduct: (id: string, data: Partial<ProductInput>) =>
    catalogApi.patch<Product>(`/products/${id}`, data).then((r) => r.data),

  deleteProduct: (id: string) =>
    catalogApi.delete<void>(`/products/${id}`).then((r) => r.data),

  // ── Product images
  attachProductImage: (
    productId: string,
    data: { url: string; key: string; altText?: string | null; isPrimary?: boolean; position?: number; width?: number | null; height?: number | null },
  ) =>
    catalogApi
      .post<ProductImage>(`/products/${productId}/images`, data)
      .then((r) => r.data),

  updateProductImage: (
    productId: string,
    imageId: string,
    data: Partial<{ isPrimary: boolean; position: number; altText: string | null }>,
  ) =>
    catalogApi
      .patch<ProductImage>(`/products/${productId}/images/${imageId}`, data)
      .then((r) => r.data),

  deleteProductImage: (productId: string, imageId: string) =>
    catalogApi
      .delete<void>(`/products/${productId}/images/${imageId}`)
      .then((r) => r.data),

  // ── Variants
  listVariants: (productId: string) =>
    catalogApi
      .get<{ items: ProductVariant[] }>(`/products/${productId}/variants`)
      .then((r) => r.data.items),

  createVariant: (productId: string, data: VariantInput) =>
    catalogApi
      .post<ProductVariant>(`/products/${productId}/variants`, data)
      .then((r) => r.data),

  updateVariant: (productId: string, variantId: string, data: Partial<VariantInput>) =>
    catalogApi
      .patch<ProductVariant>(`/products/${productId}/variants/${variantId}`, data)
      .then((r) => r.data),

  deleteVariant: (productId: string, variantId: string) =>
    catalogApi
      .delete<void>(`/products/${productId}/variants/${variantId}`)
      .then((r) => r.data),

  // ── Categories
  listCategories: (opts: { tree?: boolean } = {}) =>
    catalogApi
      .get<{ items: Category[] | CategoryNode[] }>("/categories", {
        params: opts.tree ? { tree: 1 } : undefined,
      })
      .then((r) => r.data.items),

  createCategory: (data: {
    name: string;
    slug?: string;
    parentId?: string | null;
    position?: number;
  }) => catalogApi.post<Category>("/categories", data).then((r) => r.data),

  updateCategory: (
    id: string,
    data: Partial<{ name: string; slug: string; parentId: string | null; position: number }>,
  ) => catalogApi.patch<Category>(`/categories/${id}`, data).then((r) => r.data),

  deleteCategory: (id: string) =>
    catalogApi.delete<void>(`/categories/${id}`).then((r) => r.data),

  listCategoryAttributes: (categoryId: string) =>
    catalogApi
      .get<{ items: InheritedAttribute[] }>(`/categories/${categoryId}/attributes`)
      .then((r) => r.data.items),

  attachCategoryAttribute: (
    categoryId: string,
    data: {
      attributeId: string;
      isRequired?: boolean;
      isFilterable?: boolean;
      isVariationAxis?: boolean;
      displayOrder?: number;
    },
  ) =>
    catalogApi
      .post(`/categories/${categoryId}/attributes`, data)
      .then((r) => r.data),

  detachCategoryAttribute: (categoryId: string, attributeId: string) =>
    catalogApi
      .delete<void>(`/categories/${categoryId}/attributes/${attributeId}`)
      .then((r) => r.data),

  // ── Attributes (global per-company)
  listAttributes: () =>
    catalogApi
      .get<{ items: Attribute[] }>("/attributes")
      .then((r) => r.data.items),

  createAttribute: (data: {
    key: string;
    label: string;
    type: AttributeType;
    unit?: string | null;
    options?: string[];
  }) => catalogApi.post<Attribute>("/attributes", data).then((r) => r.data),

  updateAttribute: (
    id: string,
    data: Partial<{
      label: string;
      type: AttributeType;
      unit: string | null;
      options: string[];
    }>,
  ) => catalogApi.patch<Attribute>(`/attributes/${id}`, data).then((r) => r.data),

  deleteAttribute: (id: string) =>
    catalogApi.delete<void>(`/attributes/${id}`).then((r) => r.data),

  // ── Search (public, no auth)
  search: (req: SearchRequest) =>
    catalogApi.post<SearchResponse>("/search/products", req).then((r) => r.data),
};
