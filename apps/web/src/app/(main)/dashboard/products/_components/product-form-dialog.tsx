"use client";

import { useEffect, useMemo, useState } from "react";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  catalog,
  type Attribute,
  type Category,
  type InheritedAttribute,
  type Product,
  type ProductAttributeInput,
} from "@/lib/api/catalog";
import { extractErrorMessage } from "@/lib/api/client";

import { ImageUploader, type UploadedImage } from "./image-uploader";
import { VariantMatrix, type VariantRow } from "./variant-matrix";

interface Props {
  open: boolean;
  product: Product | null;
  onClose: () => void;
}

interface FormState {
  sku: string;
  name: string;
  description: string;
  brand: string;
  priceAmount: number;
  priceCurrency: string;
  stock: number;
  isActive: boolean;
  hasVariants: boolean;
  categoryIds: string[];
  variationAxes: string[];
  attributeValues: Record<string, string | number | boolean>;
  images: UploadedImage[];
  variants: VariantRow[];
}

const emptyState = (): FormState => ({
  sku: "",
  name: "",
  description: "",
  brand: "",
  priceAmount: 0,
  priceCurrency: "USD",
  stock: 0,
  isActive: true,
  hasVariants: false,
  categoryIds: [],
  variationAxes: [],
  attributeValues: {},
  images: [],
  variants: [],
});

function stateFromProduct(p: Product): FormState {
  const attributeValues: Record<string, string | number | boolean> = {};
  for (const pa of p.productAttributes) {
    const v =
      pa.valueString !== null
        ? pa.valueString
        : pa.valueNumber !== null
          ? pa.valueNumber
          : pa.valueBool !== null
            ? pa.valueBool
            : "";
    attributeValues[pa.attribute.id] = v;
  }
  return {
    sku: p.sku,
    name: p.name,
    description: p.description,
    brand: p.brand ?? "",
    priceAmount: p.priceAmount,
    priceCurrency: p.priceCurrency,
    stock: p.stock,
    isActive: p.isActive,
    hasVariants: p.hasVariants,
    categoryIds: p.categories.map((c) => c.categoryId),
    variationAxes: p.variationAxes,
    attributeValues,
    images: p.images.map((img) => ({
      url: img.url,
      key: img.key,
      width: img.width ?? undefined,
      height: img.height ?? undefined,
      isPrimary: img.isPrimary,
    })),
    variants: p.variants.map((v) => ({
      sku: v.sku,
      priceAmount: v.priceAmount,
      stock: v.stock,
      options: Object.fromEntries(
        Object.entries(v.options).map(([k, val]) => [k, String(val)]),
      ),
      isActive: v.isActive,
    })),
  };
}

function buildAttributeFieldValue(
  attr: Attribute,
  state: FormState,
): string | number | boolean | "" {
  const v = state.attributeValues[attr.id];
  if (v === undefined) {
    return attr.type === "boolean" ? false : attr.type === "number" ? "" : "";
  }
  return v;
}

export function ProductFormDialog({ open, product, onClose }: Props) {
  const qc = useQueryClient();
  const isEdit = product !== null;
  const [state, setState] = useState<FormState>(emptyState());

  useEffect(() => {
    if (open) setState(product ? stateFromProduct(product) : emptyState());
  }, [open, product]);

  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => catalog.listCategories() as Promise<Category[]>,
    enabled: open,
  });

  // Pull attribute defs for every selected category, then merge.
  const catAttrQs = useQueries({
    queries: state.categoryIds.map((id) => ({
      queryKey: ["category-attributes", id],
      queryFn: () => catalog.listCategoryAttributes(id),
      enabled: open,
    })),
  });

  const mergedAttrDefs: InheritedAttribute[] = useMemo(() => {
    const merged = new Map<string, InheritedAttribute>();
    for (const q of catAttrQs) {
      if (!q.data) continue;
      for (const d of q.data) {
        const prev = merged.get(d.attribute.id);
        if (!prev || d.isRequired) merged.set(d.attribute.id, d);
      }
    }
    return [...merged.values()].sort((a, b) => a.displayOrder - b.displayOrder);
  }, [catAttrQs]);

  const variationAxisAttrs = mergedAttrDefs.filter((d) => d.isVariationAxis);

  const mutation = useMutation({
    mutationFn: async () => {
      const productAttributes: ProductAttributeInput[] = mergedAttrDefs
        .filter((d) => state.attributeValues[d.attribute.id] !== undefined && state.attributeValues[d.attribute.id] !== "")
        .map((d) => ({
          attributeId: d.attribute.id,
          value: state.attributeValues[d.attribute.id],
        }));

      const payload = {
        sku: state.sku,
        name: state.name,
        description: state.description,
        brand: state.brand || null,
        priceAmount: state.priceAmount,
        priceCurrency: state.priceCurrency,
        stock: state.hasVariants ? 0 : state.stock,
        isActive: state.isActive,
        hasVariants: state.hasVariants,
        variationAxes: state.hasVariants ? state.variationAxes : [],
        categoryIds: state.categoryIds,
        productAttributes,
      };

      const saved = isEdit
        ? await catalog.updateProduct(product!.id, payload)
        : await catalog.createProduct(payload);

      // Persist images: simple approach — for create, attach all from scratch.
      // For edit, attach images we have keys for that aren't already on product.
      const existingKeys = new Set((product?.images ?? []).map((i) => i.key));
      for (const img of state.images) {
        if (existingKeys.has(img.key)) continue;
        await catalog.attachProductImage(saved.id, {
          url: img.url,
          key: img.key,
          isPrimary: img.isPrimary ?? false,
          width: img.width ?? null,
          height: img.height ?? null,
        });
      }

      // Persist variants when hasVariants
      if (state.hasVariants) {
        // For simplicity, only handles create flow. Edit flow updates not implemented here —
        // existing variants stay; user manages them on detail page (TODO future).
        if (!isEdit) {
          for (const v of state.variants) {
            await catalog.createVariant(saved.id, {
              sku: v.sku,
              priceAmount: v.priceAmount,
              priceCurrency: state.priceCurrency,
              stock: v.stock,
              options: v.options,
              isActive: v.isActive,
            });
          }
        }
      }

      return saved;
    },
    onSuccess: () => {
      toast.success(isEdit ? "Product updated" : "Product created");
      qc.invalidateQueries({ queryKey: ["products"] });
      onClose();
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Save failed")),
  });

  const setAttrValue = (attrId: string, value: string | number | boolean) =>
    setState((s) => ({ ...s, attributeValues: { ...s.attributeValues, [attrId]: value } }));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit product" : "New product"}</DialogTitle>
          <DialogDescription>
            Prices in minor units (cents). 1999 = $19.99. With variants enabled, the base price
            auto-syncs to the cheapest variant.
          </DialogDescription>
        </DialogHeader>

        <form
          id="product-form"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="space-y-5"
        >
          <section className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label className="text-xs">Name</Label>
              <Input
                value={state.name}
                onChange={(e) => setState((s) => ({ ...s, name: e.target.value }))}
                placeholder="e.g. MacBook Pro 14"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">SKU</Label>
              <Input
                value={state.sku}
                onChange={(e) => setState((s) => ({ ...s, sku: e.target.value }))}
                placeholder="MBP14-001"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Brand</Label>
              <Input
                value={state.brand}
                onChange={(e) => setState((s) => ({ ...s, brand: e.target.value }))}
                placeholder="Apple"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Price (minor units)</Label>
              <Input
                type="number"
                min={0}
                value={state.priceAmount}
                onChange={(e) =>
                  setState((s) => ({ ...s, priceAmount: parseInt(e.target.value || "0", 10) }))
                }
                disabled={state.hasVariants}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Currency</Label>
              <Input
                value={state.priceCurrency}
                onChange={(e) =>
                  setState((s) => ({ ...s, priceCurrency: e.target.value.toUpperCase() }))
                }
                maxLength={3}
              />
            </div>
            {!state.hasVariants && (
              <div className="space-y-1.5">
                <Label className="text-xs">Stock</Label>
                <Input
                  type="number"
                  min={0}
                  value={state.stock}
                  onChange={(e) =>
                    setState((s) => ({ ...s, stock: parseInt(e.target.value || "0", 10) }))
                  }
                />
              </div>
            )}
            <div className="col-span-2 space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Textarea
                rows={3}
                value={state.description}
                onChange={(e) => setState((s) => ({ ...s, description: e.target.value }))}
              />
            </div>
          </section>

          <section className="space-y-2">
            <Label className="text-xs">Categories</Label>
            <div className="flex flex-wrap gap-1.5">
              {((categoriesQ.data ?? []) as Category[]).map((c) => {
                const on = state.categoryIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setState((s) => ({
                        ...s,
                        categoryIds: on
                          ? s.categoryIds.filter((x) => x !== c.id)
                          : [...s.categoryIds, c.id],
                      }))
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs ${
                      on ? "border-primary bg-primary/10 text-primary" : "border-border"
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
              {((categoriesQ.data ?? []) as Category[]).length === 0 && (
                <p className="text-xs text-muted-foreground">No categories — create one first.</p>
              )}
            </div>
          </section>

          {mergedAttrDefs.length > 0 && (
            <section className="space-y-3">
              <Label className="text-xs">Attributes from selected categories</Label>
              <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3">
                {mergedAttrDefs.map((def) => {
                  const a = def.attribute;
                  const value = buildAttributeFieldValue(a, state);
                  return (
                    <div key={a.id} className="space-y-1">
                      <Label className="text-xs">
                        {a.label}
                        {a.unit && (
                          <span className="text-muted-foreground"> ({a.unit})</span>
                        )}
                        {def.isRequired && <span className="text-destructive"> *</span>}
                      </Label>
                      {a.type === "enum" ? (
                        <Select
                          value={String(value)}
                          onValueChange={(v) => setAttrValue(a.id, v)}
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue placeholder="select…" />
                          </SelectTrigger>
                          <SelectContent>
                            {a.options.map((o) => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : a.type === "boolean" ? (
                        <div className="flex items-center gap-2">
                          <Checkbox
                            checked={Boolean(value)}
                            onCheckedChange={(v) => setAttrValue(a.id, Boolean(v))}
                          />
                          <span className="text-xs text-muted-foreground">Yes / no</span>
                        </div>
                      ) : a.type === "number" ? (
                        <Input
                          type="number"
                          step="any"
                          value={value === "" ? "" : Number(value)}
                          onChange={(e) =>
                            setAttrValue(a.id, e.target.value === "" ? "" : parseFloat(e.target.value) as any)
                          }
                          className="h-8"
                        />
                      ) : (
                        <Input
                          value={String(value)}
                          onChange={(e) => setAttrValue(a.id, e.target.value)}
                          className="h-8"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="prod-has-variants"
                checked={state.hasVariants}
                onCheckedChange={(v) => setState((s) => ({ ...s, hasVariants: Boolean(v) }))}
              />
              <Label htmlFor="prod-has-variants" className="text-xs font-normal">
                This product has variants (e.g. color, size, configuration)
              </Label>
            </div>
            {state.hasVariants && (
              <VariantMatrix
                availableAxes={variationAxisAttrs}
                axes={state.variationAxes}
                onAxesChange={(axes) => setState((s) => ({ ...s, variationAxes: axes }))}
                variants={state.variants}
                onVariantsChange={(variants) => setState((s) => ({ ...s, variants }))}
              />
            )}
          </section>

          <section className="space-y-2">
            <Label className="text-xs">Images</Label>
            <ImageUploader
              value={state.images}
              onChange={(images) => setState((s) => ({ ...s, images }))}
            />
          </section>

          <section className="flex items-center gap-2">
            <Checkbox
              id="prod-active"
              checked={state.isActive}
              onCheckedChange={(v) => setState((s) => ({ ...s, isActive: Boolean(v) }))}
            />
            <Label htmlFor="prod-active" className="text-xs font-normal">
              Active (visible on storefront)
            </Label>
          </section>
        </form>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving…" : isEdit ? "Save changes" : "Create product"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
