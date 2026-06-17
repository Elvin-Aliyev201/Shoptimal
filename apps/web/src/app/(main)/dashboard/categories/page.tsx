"use client";

import { useState } from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FolderPlus, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AuthGuard } from "@/components/auth/auth-guard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { catalog, type CategoryNode } from "@/lib/api/catalog";
import { extractErrorMessage } from "@/lib/api/client";

import { CategoryAttributesDrawer } from "./_components/category-attributes-drawer";

function CategoriesPageInner() {
  const qc = useQueryClient();
  const [parent, setParent] = useState<CategoryNode | null>(null);
  const [name, setName] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [attrDrawerFor, setAttrDrawerFor] = useState<CategoryNode | null>(null);

  const list = useQuery({
    queryKey: ["categories", { tree: true }],
    queryFn: () => catalog.listCategories({ tree: true }) as Promise<CategoryNode[]>,
  });

  const create = useMutation({
    mutationFn: () =>
      catalog.createCategory({
        name,
        parentId: parent?.id ?? null,
      }),
    onSuccess: () => {
      toast.success("Category created");
      setName("");
      if (parent) setExpanded((p) => ({ ...p, [parent.id]: true }));
      setParent(null);
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Create failed")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => catalog.deleteCategory(id),
    onSuccess: () => {
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Delete failed")),
  });

  const rename = useMutation({
    mutationFn: (vars: { id: string; name: string }) => catalog.updateCategory(vars.id, { name: vars.name }),
    onSuccess: () => {
      toast.success("Renamed");
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Rename failed")),
  });

  const renderNode = (n: CategoryNode, depth: number) => {
    const isExpanded = expanded[n.id] ?? true;
    const hasChildren = n.children.length > 0;
    return (
      <div key={n.id}>
        <div
          className="group flex items-center gap-1 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
        >
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground disabled:opacity-30"
            onClick={() => setExpanded((p) => ({ ...p, [n.id]: !isExpanded }))}
            disabled={!hasChildren}
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )
            ) : (
              <span className="block size-4" />
            )}
          </button>

          {editingId === n.id ? (
            <Input
              value={editingName}
              autoFocus
              onChange={(e) => setEditingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && editingName.trim()) rename.mutate({ id: n.id, name: editingName.trim() });
                if (e.key === "Escape") setEditingId(null);
              }}
              onBlur={() => editingName.trim() && rename.mutate({ id: n.id, name: editingName.trim() })}
              className="h-7 max-w-[280px] text-sm"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingId(n.id);
                setEditingName(n.name);
              }}
              className="cursor-text font-medium hover:underline"
            >
              {n.name}
            </button>
          )}
          <span className="font-mono text-xs text-muted-foreground">{n.slug}</span>

          <div className="ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAttrDrawerFor(n)}
              title="Attributes"
            >
              <Settings2 className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setParent(n)}
              title="Add child"
            >
              <FolderPlus className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (confirm(`Delete "${n.name}"? Children will be re-parented to its parent.`))
                  remove.mutate(n.id);
              }}
              title="Delete"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
        {isExpanded && hasChildren && (
          <div>{n.children.map((c) => renderNode(c, depth + 1))}</div>
        )}
      </div>
    );
  };

  const tree = (list.data ?? []) as CategoryNode[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-semibold text-2xl">Categories</h1>
        <p className="text-sm text-muted-foreground">
          Tree of categories. Subcategories inherit parents' attributes. Click a name to rename.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Add {parent ? `child of "${parent.name}"` : "root category"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              create.mutate();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium">Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Laptops"
              />
            </div>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              <Plus className="size-4" /> {create.isPending ? "Saving…" : "Add"}
            </Button>
            {parent && (
              <Button type="button" variant="ghost" onClick={() => setParent(null)}>
                Cancel (back to root)
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All categories</CardTitle>
        </CardHeader>
        <CardContent>
          {list.isLoading && (
            <div className="text-center text-sm text-muted-foreground">Loading…</div>
          )}
          {!list.isLoading && tree.length === 0 && (
            <div className="text-center text-sm text-muted-foreground">No categories yet.</div>
          )}
          <div className="divide-y rounded-md border">
            {tree.map((n) => renderNode(n, 0))}
          </div>
        </CardContent>
      </Card>

      <CategoryAttributesDrawer
        category={attrDrawerFor}
        onClose={() => setAttrDrawerFor(null)}
      />
    </div>
  );
}

export default function CategoriesPage() {
  return (
    <AuthGuard requireCompany requireOnboardedCompany>
      <CategoriesPageInner />
    </AuthGuard>
  );
}
