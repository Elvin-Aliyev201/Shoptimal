"use client";

import { useEffect, useState, type ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useAuthStore } from "@/stores/auth/auth-store";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      }),
  );

  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  const refresh = useAuthStore((s) => s.refresh);

  useEffect(() => {
    if (hydrated && token) {
      void refresh();
    }
  }, [hydrated, token, refresh]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
