"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { Building2, MapPin, Plus } from "lucide-react";
import { toast } from "sonner";

import { AuthGuard } from "@/components/auth/auth-guard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authEndpoints } from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth/auth-store";

function CompanyPageInner() {
  const profile = useAuthStore((s) => s.profile);
  const refresh = useAuthStore((s) => s.refresh);
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");

  const add = useMutation({
    mutationFn: () =>
      authEndpoints.addCompanyAddress({
        name,
        latitude: Number(lat),
        longitude: Number(lng),
      }),
    onSuccess: async () => {
      toast.success("Address added");
      setName("");
      setLat("");
      setLng("");
      await refresh();
    },
    onError: (err) => toast.error(extractErrorMessage(err, "Failed to add address")),
  });

  if (!profile?.company) {
    return <div className="text-sm text-muted-foreground">Loading company…</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-semibold text-2xl">Company</h1>
        <p className="text-sm text-muted-foreground">Your seller profile and pickup locations.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="size-4" /> {profile.company.name}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <div>
            <span className="text-muted-foreground">Slug: </span>
            <span className="font-mono">{profile.company.slug}</span>
          </div>
          {profile.company.phone && (
            <div>
              <span className="text-muted-foreground">Phone: </span>
              {profile.company.phone}
            </div>
          )}
          <div>
            <span className="text-muted-foreground">Storefront: </span>
            <a
              href={`/${profile.company.slug}`}
              className="text-primary hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              /{profile.company.slug}
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="size-4" /> Addresses
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-2 text-sm">
            {profile.company.addresses.map((a) => (
              <li key={a.id} className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                <span className="font-medium">{a.name}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {a.latitude.toFixed(4)}, {a.longitude.toFixed(4)}
                </span>
              </li>
            ))}
            {profile.company.addresses.length === 0 && (
              <li className="text-muted-foreground">No addresses yet.</li>
            )}
          </ul>

          <form
            className="flex flex-wrap items-end gap-2 rounded-md border bg-background p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name || !lat || !lng) return;
              add.mutate();
            }}
          >
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Label</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Warehouse #2" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Latitude</label>
              <Input value={lat} onChange={(e) => setLat(e.target.value)} type="number" step="any" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Longitude</label>
              <Input value={lng} onChange={(e) => setLng(e.target.value)} type="number" step="any" />
            </div>
            <Button type="submit" disabled={add.isPending}>
              <Plus className="size-4" /> {add.isPending ? "Adding…" : "Add address"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function CompanyPage() {
  return (
    <AuthGuard requireCompany requireOnboardedCompany>
      <CompanyPageInner />
    </AuthGuard>
  );
}
