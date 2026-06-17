"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { authEndpoints, type UserType } from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";

import { OtpForm } from "./otp-form";

const formSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address." }),
  userType: z.enum(["user", "company"]),
});

type FormValues = z.infer<typeof formSchema>;

export function RegisterForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [pending, setPending] = useState({ email: "", userType: "user" as UserType });
  const [sending, setSending] = useState(false);

  const form = useForm<FormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(formSchema as any),
    defaultValues: { email: "", userType: "company" },
  });

  const onSubmit = async (data: FormValues) => {
    setSending(true);
    try {
      await authEndpoints.register(data.email, data.userType);
      setPending(data);
      setStep("otp");
      toast.success("OTP sent", {
        description: `We sent a 6-digit code to ${data.email}.`,
      });
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not register"));
    } finally {
      setSending(false);
    }
  };

  if (step === "otp") {
    return (
      <OtpForm
        email={pending.email}
        purpose="register"
        onBack={() => setStep("email")}
        onSuccess={async (user) => {
          if (user.userType === "company" && !user.companyId) {
            router.push("/onboarding/company");
          } else {
            router.push("/dashboard/default");
          }
        }}
      />
    );
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <FieldGroup className="gap-4">
        <Controller
          control={form.control}
          name="email"
          render={({ field, fieldState }) => (
            <Field className="gap-1.5" data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="register-email">Email Address</FieldLabel>
              <Input
                {...field}
                id="register-email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="userType"
          render={({ field }) => (
            <Field className="gap-2">
              <FieldLabel>I'm signing up as</FieldLabel>
              <RadioGroup
                className="grid grid-cols-2 gap-2"
                value={field.value}
                onValueChange={field.onChange}
              >
                <Label className="flex cursor-pointer items-center gap-2 rounded-md border p-3 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5">
                  <RadioGroupItem value="company" />
                  <span className="text-sm">Seller (company)</span>
                </Label>
                <Label className="flex cursor-pointer items-center gap-2 rounded-md border p-3 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5">
                  <RadioGroupItem value="user" />
                  <span className="text-sm">Buyer</span>
                </Label>
              </RadioGroup>
            </Field>
          )}
        />
      </FieldGroup>
      <Button className="w-full" type="submit" disabled={sending}>
        {sending ? "Sending OTP…" : "Create account"}
      </Button>
    </form>
  );
}
