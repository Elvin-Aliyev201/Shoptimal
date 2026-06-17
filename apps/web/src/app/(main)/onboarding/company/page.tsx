"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, MapPin } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AuthGuard } from "@/components/auth/auth-guard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authEndpoints } from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth/auth-store";

const schema = z.object({
  name: z.string().min(1, "Required").max(120),
  phone: z.string().min(3, "Required").max(32),
  addressName: z.string().min(1, "Required").max(120),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
});

type FormValues = z.infer<typeof schema>;

function CompanyOnboardingInner() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const refresh = useAuthStore((s) => s.refresh);
  const user = useAuthStore((s) => s.user);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<FormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(schema as any),
    defaultValues: {
      name: "",
      phone: "",
      addressName: "Headquarters",
      latitude: 40.4093,
      longitude: 49.8671,
    },
  });

  const onSubmit = async (values: FormValues) => {
    if (!user) return;
    setSubmitting(true);
    try {
      const result = await authEndpoints.createCompany({
        name: values.name,
        phone: values.phone,
        address: {
          name: values.addressName,
          latitude: values.latitude,
          longitude: values.longitude,
        },
      });
      setSession(result.token, {
        ...user,
        companyId: result.company?.id ?? null,
      });
      await refresh();
      toast.success("Company created");
      router.push("/dashboard/default");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not create company"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/30 p-6">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Building2 className="size-5" /> Set up your company
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            We need a few details to create your seller profile and main address.
          </p>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FieldGroup className="gap-4">
              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                    <FieldLabel>Company name</FieldLabel>
                    <Input {...field} placeholder="Acme Trading" />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="phone"
                render={({ field, fieldState }) => (
                  <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                    <FieldLabel>Phone</FieldLabel>
                    <Input {...field} placeholder="+994 50 000 00 00" />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </FieldGroup>

            <div className="space-y-3 rounded-md border bg-background p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <MapPin className="size-4" /> Main address
              </div>
              <FieldGroup className="gap-4">
                <Controller
                  control={form.control}
                  name="addressName"
                  render={({ field, fieldState }) => (
                    <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                      <FieldLabel>Address label</FieldLabel>
                      <Input {...field} placeholder="Headquarters, Warehouse #1, …" />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Controller
                    control={form.control}
                    name="latitude"
                    render={({ field, fieldState }) => (
                      <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                        <FieldLabel>Latitude</FieldLabel>
                        <Input {...field} type="number" step="any" />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="longitude"
                    render={({ field, fieldState }) => (
                      <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                        <FieldLabel>Longitude</FieldLabel>
                        <Input {...field} type="number" step="any" />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                </div>
              </FieldGroup>
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating…" : "Create company"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function CompanyOnboardingPage() {
  return (
    <AuthGuard requireCompany>
      <CompanyOnboardingInner />
    </AuthGuard>
  );
}
