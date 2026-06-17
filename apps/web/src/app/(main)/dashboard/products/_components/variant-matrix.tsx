"use client";

import { useMemo, useState } from "react";

import { Plus, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Attribute, InheritedAttribute } from "@/lib/api/catalog";

export interface VariantRow {
  sku: string;
  priceAmount: number;
  stock: number;
  options: Record<string, string>;
  isActive: boolean;
}

interface Props {
  /** Attribute definitions from the product's category (filtered to isVariationAxis). */
  availableAxes: InheritedAttribute[];
  /** Currently selected variation axis keys. */
  axes: string[];
  onAxesChange: (next: string[]) => void;
  variants: VariantRow[];
  onVariantsChange: (next: VariantRow[]) => void;
}

function attrOptionValues(attr: Attribute, custom: string[]): string[] {
  if (attr.type === "enum") return attr.options;
  return custom;
}

export function VariantMatrix({
  availableAxes,
  axes,
  onAxesChange,
  variants,
  onVariantsChange,
}: Props) {
  // For non-enum axes, the user types possible values per axis.
  const [customValues, setCustomValues] = useState<Record<string, string[]>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const axesMeta = useMemo(
    () =>
      axes
        .map((k) => availableAxes.find((a) => a.attribute.key === k))
        .filter((x): x is InheritedAttribute => Boolean(x)),
    [axes, availableAxes],
  );

  function generateMatrix() {
    const valuesPerAxis = axes.map((k) => {
      const meta = availableAxes.find((a) => a.attribute.key === k)?.attribute;
      if (!meta) return [];
      return attrOptionValues(meta, customValues[k] ?? []);
    });
    if (valuesPerAxis.some((v) => v.length === 0)) return;

    const combos: Record<string, string>[] = [{}];
    for (let i = 0; i < axes.length; i++) {
      const key = axes[i];
      const next: Record<string, string>[] = [];
      for (const c of combos) {
        for (const v of valuesPerAxis[i]) next.push({ ...c, [key]: v });
      }
      combos.length = 0;
      combos.push(...next);
    }

    const newRows: VariantRow[] = combos.map((opts) => {
      // preserve existing row if same options
      const match = variants.find((v) =>
        Object.keys(opts).every((k) => v.options[k] === opts[k]),
      );
      return (
        match ?? {
          sku: Object.values(opts).join("-").toLowerCase(),
          priceAmount: 0,
          stock: 0,
          options: opts,
          isActive: true,
        }
      );
    });
    onVariantsChange(newRows);
  }

  const updateRow = (idx: number, patch: Partial<VariantRow>) => {
    const next = [...variants];
    next[idx] = { ...next[idx], ...patch };
    onVariantsChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label className="text-xs font-medium">Variation axes</Label>
        <div className="flex flex-wrap gap-1.5">
          {availableAxes.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No variation-axis attributes attached to this category. Go to Categories → drawer
              → mark an attribute as "Can be used as variation axis".
            </p>
          )}
          {availableAxes.map((a) => {
            const on = axes.includes(a.attribute.key);
            return (
              <button
                key={a.attribute.id}
                type="button"
                onClick={() =>
                  onAxesChange(
                    on ? axes.filter((k) => k !== a.attribute.key) : [...axes, a.attribute.key],
                  )
                }
                className={`rounded-md border px-2.5 py-1 text-xs ${
                  on ? "border-primary bg-primary/10 text-primary" : "border-border"
                }`}
              >
                {a.attribute.label}
              </button>
            );
          })}
        </div>
      </div>

      {axes.length > 0 && (
        <div className="space-y-3 rounded-md border bg-muted/30 p-3">
          <div className="text-xs font-medium">Possible values per axis</div>
          {axesMeta.map((a) => {
            const isEnum = a.attribute.type === "enum";
            const values = isEnum ? a.attribute.options : customValues[a.attribute.key] ?? [];
            return (
              <div key={a.attribute.id} className="space-y-1.5">
                <div className="text-xs text-muted-foreground">
                  {a.attribute.label} {isEnum && "(enum — fixed)"}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {values.map((v) => (
                    <Badge key={v} variant="secondary" className="gap-1">
                      {v}
                      {!isEnum && (
                        <button
                          type="button"
                          onClick={() =>
                            setCustomValues((p) => ({
                              ...p,
                              [a.attribute.key]: (p[a.attribute.key] ?? []).filter((x) => x !== v),
                            }))
                          }
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </Badge>
                  ))}
                  {!isEnum && (
                    <div className="flex gap-1">
                      <Input
                        value={drafts[a.attribute.key] ?? ""}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [a.attribute.key]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const v = (drafts[a.attribute.key] ?? "").trim();
                            if (!v) return;
                            setCustomValues((p) => ({
                              ...p,
                              [a.attribute.key]: [...(p[a.attribute.key] ?? []), v],
                            }));
                            setDrafts((p) => ({ ...p, [a.attribute.key]: "" }));
                          }
                        }}
                        placeholder="add value, Enter"
                        className="h-7 w-28 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <Button type="button" size="sm" variant="secondary" onClick={generateMatrix}>
            <Plus className="size-3.5" /> Generate matrix
          </Button>
        </div>
      )}

      {variants.length > 0 && (
        <div className="space-y-2">
          <Label className="text-xs font-medium">Variants ({variants.length})</Label>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40">
                <tr>
                  {axes.map((a) => (
                    <th key={a} className="px-2 py-1.5 text-left">
                      {a}
                    </th>
                  ))}
                  <th className="px-2 py-1.5 text-left">SKU</th>
                  <th className="px-2 py-1.5 text-left">Price (¢)</th>
                  <th className="px-2 py-1.5 text-left">Stock</th>
                  <th className="px-2 py-1.5"></th>
                </tr>
              </thead>
              <tbody>
                {variants.map((v, idx) => (
                  <tr key={idx} className="border-t">
                    {axes.map((a) => (
                      <td key={a} className="px-2 py-1">
                        <span className="font-mono">{v.options[a] ?? "—"}</span>
                      </td>
                    ))}
                    <td className="px-2 py-1">
                      <Input
                        value={v.sku}
                        onChange={(e) => updateRow(idx, { sku: e.target.value })}
                        className="h-7 text-xs"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <Input
                        type="number"
                        min={0}
                        value={v.priceAmount}
                        onChange={(e) =>
                          updateRow(idx, { priceAmount: parseInt(e.target.value || "0", 10) })
                        }
                        className="h-7 w-24 text-xs"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <Input
                        type="number"
                        min={0}
                        value={v.stock}
                        onChange={(e) =>
                          updateRow(idx, { stock: parseInt(e.target.value || "0", 10) })
                        }
                        className="h-7 w-20 text-xs"
                      />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() =>
                          onVariantsChange(variants.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
