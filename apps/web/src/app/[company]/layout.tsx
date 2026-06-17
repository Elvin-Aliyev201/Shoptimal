import type { ReactNode } from "react";

import Link from "next/link";

import { APP_CONFIG } from "@/config/app-config";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link href="/" className="font-semibold tracking-tight">
            {APP_CONFIG.name}
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/auth/v2/login" className="hover:text-foreground">
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        {APP_CONFIG.copyright}
      </footer>
    </div>
  );
}
