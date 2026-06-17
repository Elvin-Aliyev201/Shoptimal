"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { catalog, type CategoryNode } from "@/lib/api/catalog";
import { extractErrorMessage } from "@/lib/api/client";
import { useState } from "react";

interface Props {
  category: CategoryNode | null;
  onClose: () => void;
}

export function CategoryAttributesDrawer({ category, onClose }: Props) {
  const qc = useQueryClient();
  const [pickAttrId, setPickAttrId] = useState<string>("");
  const [isRequired, setIsRequired] = useState(false);
  const [isFilterable, setIsFilterable] = useState(true);
  const [isVariationAxis, setIsVariationAxis] = useState(false);

  const allAttrs = useQuery({
    queryKey: ["attributes"],
    queryFn: catalog.listAttributes,
    enabled: category !== null,
  });

  const linked = useQuery({
    queryKey: ["category-attributes", category?.id],
    queryFn: () => catalog.listCategoryAttributes(category!.id),
    enabled: category !== null,
  });

  const attach = useMutation({
    mutationFn: () =>
      catalog.attachCategoryAttribute(category!.id, {
        attributeId: pickAttrId,
        isRequired,
        isFilterable,
        isVariationAxis,
      }),
    onSuccess: () => {
      toast.success("Attribute attached");
      setPickAttrId("");
      setIsRequired(false);
      setIsFilterable(true);
      setIsVariationAxis(false);
      qc.invalidateQueries({ queryKey: ["category-attributes", category?.id] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Attach failed")),
  });

  const detach = useMutation({
    mutationFn: (attributeId: string) =>
      catalog.detachCategoryAttribute(category!.id, attributeId),
    onSuccess: () => {
      toast.success("Detached");
      qc.invalidateQueries({ queryKey: ["category-attributes", category?.id] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Detach failed")),
  });

  const items = linked.data ?? [];
  const linkedIds = new Set(items.filter((i) => !i.inheritedFrom).map((i) => i.attribute.id));
  const available = (allAttrs.data ?? []).filter((a) => !linkedIds.has(a.id));

  return (
    <Sheet open={category !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-[440px] sm:max-w-[440px] overflow-y-auto p-4">
        <SheetHeader>
          <SheetTitle>Attributes — {category?.name}</SheetTitle>
          <SheetDescription>
            Attach attribute definitions to this category. Subcategories inherit them.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-6">
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Attached</h3>
            {linked.isLoading && (
              <p className="text-xs text-muted-foreground">Loading…</p>
            )}
            {!linked.isLoading && items.length === 0 && (
              <p className="text-xs text-muted-foreground">No attributes yet.</p>
            )}
            <ul className="space-y-1">
              {items.map((i) => (
                <li
                  key={i.attribute.id}
                  className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm"
                >
                  <div>
                    <div className="font-medium">{i.attribute.label}</div>
                    <div className="text-xs text-muted-foreground">
                      <span className="font-mono">{i.attribute.key}</span> · {i.attribute.type}
                      {i.attribute.unit ? ` · ${i.attribute.unit}` : ""}
                      {i.isRequired ? " · required" : ""}
                      {i.isVariationAxis ? " · variation axis" : ""}
                      {i.inheritedFrom ? ` · inherited from ${i.inheritedFrom.name}` : ""}
                    </div>
                  </div>
                  {!i.inheritedFrom && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => detach.mutate(i.attribute.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 rounded-md border bg-background p-3">
            <h3 className="text-sm font-medium">Attach attribute</h3>
            <div className="space-y-2">
              <Label className="text-xs">Attribute</Label>
              <Select value={pickAttrId} onValueChange={setPickAttrId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={available.length ? "Select…" : "All attached"} />
                </SelectTrigger>
                <SelectContent>
                  {available.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.label} — {a.key}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="flex cursor-pointer items-center gap-2 text-xs">
                <Checkbox checked={isRequired} onCheckedChange={(v) => setIsRequired(Boolean(v))} />
                Required for products in this category
              </Label>
              <Label className="flex cursor-pointer items-center gap-2 text-xs">
                <Checkbox
                  checked={isFilterable}
                  onCheckedChange={(v) => setIsFilterable(Boolean(v))}
                />
                Use as filter on storefront
              </Label>
              <Label className="flex cursor-pointer items-center gap-2 text-xs">
                <Checkbox
                  checked={isVariationAxis}
                  onCheckedChange={(v) => setIsVariationAxis(Boolean(v))}
                />
                Can be used as variation axis (color/size)
              </Label>
            </div>
            <Button
              type="button"
              className="w-full"
              onClick={() => attach.mutate()}
              disabled={!pickAttrId || attach.isPending}
            >
              {attach.isPending ? "Attaching…" : "Attach"}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
