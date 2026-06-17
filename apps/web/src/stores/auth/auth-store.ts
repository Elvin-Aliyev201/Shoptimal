"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

import { STORAGE_KEYS } from "@/config/app-config";
import type { AuthUser, MeResponse } from "@/lib/api/auth";
import { authEndpoints } from "@/lib/api/auth";

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  profile: MeResponse | null;
  hydrated: boolean;
  setSession: (token: string, user: AuthUser) => void;
  setProfile: (profile: MeResponse) => void;
  refresh: () => Promise<MeResponse | null>;
  logout: () => void;
  markHydrated: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      profile: null,
      hydrated: false,
      setSession: (token, user) => {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(STORAGE_KEYS.accessToken, token);
        }
        set({ token, user });
      },
      setProfile: (profile) =>
        set({
          profile,
          user: {
            id: profile.id,
            email: profile.email,
            userType: profile.userType,
            companyId: profile.companyId,
          },
        }),
      refresh: async () => {
        if (!get().token) return null;
        try {
          const profile = await authEndpoints.me();
          get().setProfile(profile);
          return profile;
        } catch {
          get().logout();
          return null;
        }
      },
      logout: () => {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(STORAGE_KEYS.accessToken);
          window.localStorage.removeItem(STORAGE_KEYS.user);
        }
        set({ token: null, user: null, profile: null });
      },
      markHydrated: () => set({ hydrated: true }),
    }),
    {
      name: STORAGE_KEYS.user,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
        if (state?.token && typeof window !== "undefined") {
          window.localStorage.setItem(STORAGE_KEYS.accessToken, state.token);
        }
      },
    },
  ),
);
