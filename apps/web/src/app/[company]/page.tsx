"use client";

import { use, useMemo, useState } from "react";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SERVICE_URLS } from "@/config/app-config";
import { catalog, type CategoryNode } from "@/lib/api/catalog";

interface Props {
  params: Promise<{ company: string }>;
}

function formatPrice(amount: number, currency: string) {
  return `${(amount / 100).toFixed(2)} ${currency}`;
}

async function fetchStorefrontCategories(slug: string): Promise<CategoryNode[]> {
  const res = await fetch(`${SERVICE_URLS.catalog}/companies/${slug}/categories?tree=1`);
  if (!res.ok) return [];
  const data = await res.json();
  return data.items as CategoryNode[];
}

async function fetchStorefrontCompany(slug: string) {
  const res = await fetch(`${SERVICE_URLS.catalog}/companies/${slug}`);
  if (!res.ok) return null;
  return res.json();
}

function CategoryTree({
  nodes,
  selected,
  onSelect,
  depth = 0,
}: {
  nodes: CategoryNode[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <ul className="space-y-0.5 text-sm">
      {nodes.map((n) => {
        const isOpen = expanded[n.id] ?? depth < 1;
        const hasChildren = n.children.length > 0;
        return (
          <li key={n.id}>
            <div
              className={`flex items-center gap-1 rounded-md px-2 py-1 ${
                selected === n.id ? "bg-primary/10 text-primary" : "hover:bg-muted"
              }`}
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
            >
              <button
                type="button"
                onClick={() => setExpanded((p) => ({ ...p, [n.id]: !isOpen }))}
                className="text-muted-foreground disabled:opacity-30"
                disabled={!hasChildren}
              >
                {hasChildren ? (
                  isOpen ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )
                ) : (
                  <span className="block size-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelect(selected === n.id ? null : n.id)}
                className="flex-1 text-left"
              >
                {n.name}
              </button>
            </div>
            {isOpen && hasChildren && (
              <CategoryTree
                nodes={n.children}
                selected={selected}
                onSelect={onSelect}
                depth={depth + 1}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function StorefrontPage({ params }: Props) {
  const { company: companySlug } = use(params);

  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [priceMin, setPriceMin] = useState<string>("");
  const [priceMax, setPriceMax] = useState<string>("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<"relevance" | "price_asc" | "price_desc" | "newest">("relevance");

  const companyQ = useQuery({
    queryKey: ["storefront-company", companySlug],
    queryFn: () => fetchStorefrontCompany(companySlug),
  });

  const treeQ = useQuery({
    queryKey: ["storefront-categories", companySlug],
    queryFn: () => fetchStorefrontCategories(companySlug),
  });

  const searchReq = useMemo(
    () => ({
      companySlug,
      q: q || undefined,
      filters: {
        categoryId: categoryId ?? undefined,
        brand: selectedBrands.length ? selectedBrands : undefined,
        priceMin: priceMin ? parseInt(priceMin, 10) : undefined,
        priceMax: priceMax ? parseInt(priceMax, 10) : undefined,
        inStock: inStockOnly || undefined,
        includeSubcategories: true,
      },
      sort,
      limit: 24,
    }),
    [companySlug, q, categoryId, selectedBrands, priceMin, priceMax, inStockOnly, sort],
  );

  const resultsQ = useQuery({
    queryKey: ["storefront-search", searchReq],
    queryFn: () => catalog.search(searchReq),
  });

  if (companyQ.isLoading) {
    return <div className="p-10 text-center text-muted-foreground">Loading…</div>;
  }
  if (!companyQ.data) {
    return <div className="p-10 text-center">Company not found.</div>;
  }
  const company = companyQ.data;
  const items = resultsQ.data?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-6">
        <h1 className="text-3xl font-semibold">{company.name}</h1>
        {company.description && (
          <p className="mt-1 text-sm text-muted-foreground">{company.description}</p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(qInput);
        }}
        className="relative mb-6"
      >
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="Search products…"
          className="pl-10"
        />
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_220px_1fr]">
        <aside className="space-y-2">
          <h2 className="font-medium text-sm">Categories</h2>
          {treeQ.data && treeQ.data.length > 0 ? (
            <CategoryTree
              nodes={treeQ.data}
              selected={categoryId}
              onSelect={setCategoryId}
            />
          ) : (
            <p className="text-xs text-muted-foreground">No categories.</p>
          )}
        </aside>

        <aside className="space-y-4">
          <div className="space-y-2">
            <h2 className="font-medium text-sm">Brand</h2>
            {resultsQ.data && resultsQ.data.facets.brands.length > 0 ? (
              <ul className="space-y-1">
                {resultsQ.data.facets.brands.map((b) => (
                  <li key={b.value}>
                    <Label className="flex items-center gap-2 text-xs">
                      <Checkbox
                        checked={selectedBrands.includes(b.value)}
                        onCheckedChange={(c) =>
                          setSelectedBrands((p) =>
                            c ? [...p, b.value] : p.filter((x) => x !== b.value),
                          )
                        }
                      />
                      <span>{b.value}</span>
                      <span className="ml-auto text-muted-foreground">{b.count}</span>
                    </Label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No brands.</p>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="font-medium text-sm">Price (¢)</h2>
            <div className="flex gap-2">
              <Input
                value={priceMin}
                onChange={(e) => setPriceMin(e.target.value)}
                type="number"
                placeholder="min"
                className="h-8"
              />
              <Input
                value={priceMax}
                onChange={(e) => setPriceMax(e.target.value)}
                type="number"
                placeholder="max"
                className="h-8"
              />
            </div>
            {resultsQ.data?.facets.priceRange.min !== null && (
              <p className="text-[10px] text-muted-foreground">
                Available: {resultsQ.data?.facets.priceRange.min} –{" "}
                {resultsQ.data?.facets.priceRange.max}
              </p>
            )}
          </div>

          <Label className="flex items-center gap-2 text-xs">
            <Checkbox
              checked={inStockOnly}
              onCheckedChange={(v) => setInStockOnly(Boolean(v))}
            />
            In stock only
          </Label>

          {(selectedBrands.length || categoryId || priceMin || priceMax || inStockOnly || q) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                setSelectedBrands([]);
                setCategoryId(null);
                setPriceMin("");
                setPriceMax("");
                setInStockOnly(false);
                setQ("");
                setQInput("");
              }}
            >
              Clear filters
            </Button>
          )}
        </aside>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              {resultsQ.isLoading ? "Loading…" : `${resultsQ.data?.total ?? 0} products`}
            </div>
            <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
              <SelectTrigger className="h-8 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="relevance">Relevance</SelectItem>
                <SelectItem value="price_asc">Price: low to high</SelectItem>
                <SelectItem value="price_desc">Price: high to low</SelectItem>
                <SelectItem value="newest">Newest</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {resultsQ.isError && (
            <div className="rounded-md border border-destructive bg-destructive/5 p-4 text-sm">
              Search unavailable. Try again later.
            </div>
          )}

          {!resultsQ.isLoading && items.length === 0 && (
            <div className="rounded-md border bg-muted/30 p-10 text-center text-sm text-muted-foreground">
              No products match.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((p) => (
              <Link
                key={p.id}
                href={`/${companySlug}/products/${p.slug}`}
                className="group overflow-hidden rounded-md border bg-card transition-colors hover:border-primary"
              >
                <div className="aspect-square bg-muted">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="size-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : null}
                </div>
                <div className="space-y-1 p-3">
                  <div className="flex items-center gap-1">
                    {p.brand && (
                      <Badge variant="secondary" className="text-[10px]">
                        {p.brand}
                      </Badge>
                    )}
                    {p.hasVariants && (
                      <Badge variant="outline" className="text-[10px]">
                        variants
                      </Badge>
                    )}
                  </div>
                  <div className="line-clamp-2 text-sm font-medium">{p.name}</div>
                  <div className="text-sm">
                    {p.hasVariants ? "from " : ""}
                    {formatPrice(p.priceAmount, p.priceCurrency)}
                  </div>
                  {p.stock === 0 && (
                    <div className="text-[10px] text-destructive">Out of stock</div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
