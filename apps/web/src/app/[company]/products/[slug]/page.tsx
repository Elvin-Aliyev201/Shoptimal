"use client";

import { use, useMemo, useState } from "react";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ShoppingBag } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SERVICE_URLS } from "@/config/app-config";
import type { Product } from "@/lib/api/catalog";

interface Props {
  params: Promise<{ company: string; slug: string }>;
}

async function fetchProduct(companySlug: string, productSlug: string): Promise<Product | null> {
  const res = await fetch(
    `${SERVICE_URLS.catalog}/companies/${companySlug}/products/${productSlug}`,
  );
  if (!res.ok) return null;
  return res.json();
}

function formatPrice(amount: number, currency: string) {
  return `${(amount / 100).toFixed(2)} ${currency}`;
}

export default function ProductDetailPage({ params }: Props) {
  const { company: companySlug, slug: productSlug } = use(params);
  const [activeImage, setActiveImage] = useState(0);
  const [selectedOpts, setSelectedOpts] = useState<Record<string, string>>({});

  const productQ = useQuery({
    queryKey: ["storefront-product", companySlug, productSlug],
    queryFn: () => fetchProduct(companySlug, productSlug),
  });

  const p = productQ.data;

  // Build option choices per axis from variant data
  const axisChoices = useMemo(() => {
    if (!p) return {} as Record<string, string[]>;
    const out: Record<string, Set<string>> = {};
    for (const v of p.variants) {
      for (const [k, val] of Object.entries(v.options)) {
        (out[k] ??= new Set()).add(String(val));
      }
    }
    return Object.fromEntries(Object.entries(out).map(([k, s]) => [k, [...s]]));
  }, [p]);

  // Find matching variant for current selection
  const matchedVariant = useMemo(() => {
    if (!p || !p.hasVariants) return null;
    return (
      p.variants.find((v) => {
        return p.variationAxes.every(
          (k) => String(v.options[k]) === selectedOpts[k],
        );
      }) ?? null
    );
  }, [p, selectedOpts]);

  if (productQ.isLoading) {
    return <div className="p-10 text-center text-muted-foreground">Loading…</div>;
  }
  if (!p) {
    return (
      <div className="p-10 text-center">
        <p>Product not found.</p>
        <Link href={`/${companySlug}`} className="text-primary hover:underline">
          Back
        </Link>
      </div>
    );
  }

  const images = p.images.length > 0 ? p.images : [];
  const displayPrice = matchedVariant ? matchedVariant.priceAmount : p.priceAmount;
  const displayStock = matchedVariant ? matchedVariant.stock : p.stock;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <Link
        href={`/${companySlug}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> All products
      </Link>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <div className="space-y-3">
          <div className="aspect-square overflow-hidden rounded-md border bg-muted">
            {images[activeImage] ? (
              <img
                src={images[activeImage].url}
                alt={images[activeImage].altText ?? p.name}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                no image
              </div>
            )}
          </div>
          {images.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  className={`overflow-hidden rounded-md border ${
                    idx === activeImage ? "border-primary" : "border-border"
                  }`}
                >
                  <img src={img.url} alt="" className="aspect-square size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-1">
            {p.brand && <Badge variant="secondary">{p.brand}</Badge>}
            {p.categories.map((c) => (
              <Badge key={c.categoryId} variant="outline">
                {c.category.name}
              </Badge>
            ))}
          </div>
          <h1 className="text-2xl font-semibold">{p.name}</h1>

          <div className="text-3xl font-semibold">
            {p.hasVariants && !matchedVariant ? "from " : ""}
            {formatPrice(displayPrice, p.priceCurrency)}
          </div>

          {p.description && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">{p.description}</p>
          )}

          {p.hasVariants && p.variationAxes.length > 0 && (
            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              {p.variationAxes.map((axis) => (
                <div key={axis} className="space-y-1">
                  <div className="text-xs font-medium uppercase text-muted-foreground">
                    {axis}
                  </div>
                  <Select
                    value={selectedOpts[axis] ?? ""}
                    onValueChange={(v) =>
                      setSelectedOpts((p) => ({ ...p, [axis]: v }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(axisChoices[axis] ?? []).map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          )}

          {p.productAttributes.length > 0 && (
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <tbody>
                  {p.productAttributes.map((pa) => {
                    const v =
                      pa.valueString ??
                      (pa.valueNumber !== null ? String(pa.valueNumber) : null) ??
                      (pa.valueBool !== null ? (pa.valueBool ? "Yes" : "No") : null);
                    if (v === null) return null;
                    return (
                      <tr key={pa.attributeId} className="border-b last:border-b-0">
                        <td className="px-3 py-1.5 text-muted-foreground">{pa.attribute.label}</td>
                        <td className="px-3 py-1.5 font-medium">
                          {v}
                          {pa.attribute.unit ? ` ${pa.attribute.unit}` : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="text-xs text-muted-foreground">
            {displayStock > 0 ? `${displayStock} in stock` : <span className="text-destructive">Out of stock</span>}
          </div>

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={displayStock === 0 || (p.hasVariants && !matchedVariant)}
            onClick={() => {
              // TODO(phase-3): hit order-service POST / with the selected variant
              toast.success("Order placed (stub) — wiring order-service next.");
            }}
          >
            <ShoppingBag className="size-4" /> Buy in one click
          </Button>
        </div>
      </div>
    </div>
  );
}
