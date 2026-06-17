"use client";

import { useState } from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { AuthGuard } from "@/components/auth/auth-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { catalog, type AttributeType } from "@/lib/api/catalog";
import { extractErrorMessage } from "@/lib/api/client";

function AttributesPageInner() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["attributes"], queryFn: catalog.listAttributes });

  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [type, setType] = useState<AttributeType>("string");
  const [unit, setUnit] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const [optDraft, setOptDraft] = useState("");

  const reset = () => {
    setKey("");
    setLabel("");
    setType("string");
    setUnit("");
    setOptions([]);
    setOptDraft("");
  };

  const create = useMutation({
    mutationFn: () =>
      catalog.createAttribute({
        key: key.trim(),
        label: label.trim(),
        type,
        unit: unit.trim() || null,
        options: type === "enum" ? options : [],
      }),
    onSuccess: () => {
      toast.success("Attribute created");
      setOpen(false);
      reset();
      qc.invalidateQueries({ queryKey: ["attributes"] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Create failed")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => catalog.deleteAttribute(id),
    onSuccess: () => {
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["attributes"] });
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Delete failed")),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl">Attributes</h1>
          <p className="text-sm text-muted-foreground">
            Define filterable properties (color, brand, RAM…). Attach to categories from the
            Categories page.
          </p>
        </div>
        <Dialog open={open} onOpenChange={(o) => (o ? (reset(), setOpen(true)) : setOpen(false))}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="size-4" /> New attribute
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New attribute</DialogTitle>
              <DialogDescription>Key is the machine-readable identifier (used by AI search). Label is what humans see.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Key</Label>
                  <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="ram" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Label</Label>
                  <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="RAM" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Type</Label>
                  <Select value={type} onValueChange={(v) => setType(v as AttributeType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="string">String</SelectItem>
                      <SelectItem value="number">Number</SelectItem>
                      <SelectItem value="enum">Enum (fixed set)</SelectItem>
                      <SelectItem value="boolean">Boolean (yes/no)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Unit (optional)</Label>
                  <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="GB" />
                </div>
              </div>
              {type === "enum" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Options</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {options.map((o, i) => (
                      <Badge key={i} variant="secondary" className="gap-1">
                        {o}
                        <button
                          type="button"
                          onClick={() => setOptions((p) => p.filter((_, idx) => idx !== i))}
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={optDraft}
                      onChange={(e) => setOptDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && optDraft.trim()) {
                          e.preventDefault();
                          setOptions((p) => [...p, optDraft.trim()]);
                          setOptDraft("");
                        }
                      }}
                      placeholder="red, blue, … (Enter to add)"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        if (!optDraft.trim()) return;
                        setOptions((p) => [...p, optDraft.trim()]);
                        setOptDraft("");
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => create.mutate()}
                disabled={!key.trim() || !label.trim() || create.isPending || (type === "enum" && options.length === 0)}
              >
                {create.isPending ? "Saving…" : "Create"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All attributes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Label</TableHead>
                  <TableHead>Key</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Options</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isLoading && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      Loading…
                    </TableCell>
                  </TableRow>
                )}
                {!list.isLoading && (list.data ?? []).length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      No attributes yet.
                    </TableCell>
                  </TableRow>
                )}
                {(list.data ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.label}</TableCell>
                    <TableCell className="font-mono text-xs">{a.key}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{a.type}</Badge>
                    </TableCell>
                    <TableCell>{a.unit ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {a.options.length ? a.options.join(", ") : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          if (confirm(`Delete attribute "${a.label}"?`)) remove.mutate(a.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function AttributesPage() {
  return (
    <AuthGuard requireCompany requireOnboardedCompany>
      <AttributesPageInner />
    </AuthGuard>
  );
}
