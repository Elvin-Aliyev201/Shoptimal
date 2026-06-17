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
import { authEndpoints } from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";

import { OtpForm } from "./otp-form";

const emailSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address." }),
});

type EmailForm = z.infer<typeof emailSchema>;

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);

  const form = useForm<EmailForm>({
    // zod 4 + @hookform/resolvers 5.x typing mismatch on _zod.version.minor; runtime is fine.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(emailSchema as any),
    defaultValues: { email: "" },
  });

  const onSubmit = async ({ email: value }: EmailForm) => {
    setSending(true);
    try {
      await authEndpoints.login(value);
      setEmail(value);
      setStep("otp");
      toast.success("OTP sent", { description: `Check ${value} for the 6-digit code.` });
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not send OTP"));
    } finally {
      setSending(false);
    }
  };

  if (step === "otp") {
    return (
      <OtpForm
        email={email}
        purpose="login"
        onBack={() => setStep("email")}
        onSuccess={async () => {
          router.push("/dashboard/default");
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
              <FieldLabel htmlFor="login-email">Email Address</FieldLabel>
              <Input
                {...field}
                id="login-email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      </FieldGroup>
      <Button className="w-full" type="submit" disabled={sending}>
        {sending ? "Sending OTP…" : "Send code"}
      </Button>
    </form>
  );
}
