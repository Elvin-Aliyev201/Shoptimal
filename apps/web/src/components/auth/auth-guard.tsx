"use client";

import { useEffect, type ReactNode } from "react";

import { useRouter } from "next/navigation";

import { useAuthStore } from "@/stores/auth/auth-store";

interface Props {
  children: ReactNode;
  /** If true, require user.userType === 'company' */
  requireCompany?: boolean;
  /** If true, require user already has a companyId */
  requireOnboardedCompany?: boolean;
}

export function AuthGuard({ children, requireCompany, requireOnboardedCompany }: Props) {
  const router = useRouter();
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (!hydrated) return;
    if (!token || !user) {
      router.replace("/auth/v2/login");
      return;
    }
    if (requireCompany && user.userType !== "company") {
      router.replace("/dashboard/default");
      return;
    }
    if (requireOnboardedCompany && !user.companyId) {
      router.replace("/onboarding/company");
    }
  }, [hydrated, token, user, requireCompany, requireOnboardedCompany, router]);

  if (!hydrated || !token || !user) {
    return (
      <div className="flex h-dvh items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  return <>{children}</>;
}
