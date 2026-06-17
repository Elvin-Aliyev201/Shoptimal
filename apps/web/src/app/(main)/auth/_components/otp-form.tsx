"use client";

import { useState } from "react";

import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { authEndpoints, type AuthUser, type OtpPurpose } from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth/auth-store";

interface Props {
  email: string;
  purpose: OtpPurpose;
  onBack: () => void;
  onSuccess: (user: AuthUser) => void | Promise<void>;
}

export function OtpForm({ email, purpose, onBack, onSuccess }: Props) {
  const setSession = useAuthStore((s) => s.setSession);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const submit = async (value: string) => {
    if (value.length !== 6) return;
    setSubmitting(true);
    try {
      const data =
        purpose === "register"
          ? await authEndpoints.verifyRegister(email, value)
          : await authEndpoints.verifyLogin(email, value);
      setSession(data.token, data.user);
      toast.success("You're in.");
      await onSuccess(data.user);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Invalid or expired code"));
      setCode("");
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await authEndpoints.resend(email, purpose);
      toast.success("New code sent");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not resend"));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Field className="items-center gap-2">
        <FieldLabel className="text-center text-sm text-muted-foreground">
          Enter the 6-digit code we sent to <span className="font-medium text-foreground">{email}</span>
        </FieldLabel>
        <InputOTP
          maxLength={6}
          value={code}
          onChange={(v) => {
            setCode(v);
            if (v.length === 6) submit(v);
          }}
          disabled={submitting}
        >
          <InputOTPGroup>
            <InputOTPSlot index={0} />
            <InputOTPSlot index={1} />
            <InputOTPSlot index={2} />
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            <InputOTPSlot index={3} />
            <InputOTPSlot index={4} />
            <InputOTPSlot index={5} />
          </InputOTPGroup>
        </InputOTP>
      </Field>

      <Button
        type="button"
        className="w-full"
        disabled={code.length !== 6 || submitting}
        onClick={() => submit(code)}
      >
        {submitting ? "Verifying…" : "Verify"}
      </Button>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <button type="button" onClick={onBack} className="flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-3" /> Change email
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={resending}
          className="hover:text-foreground"
        >
          {resending ? "Resending…" : "Resend code"}
        </button>
      </div>
    </div>
  );
}
