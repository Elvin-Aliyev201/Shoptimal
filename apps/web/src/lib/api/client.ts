import axios, { type AxiosInstance } from "axios";

import { SERVICE_URLS, STORAGE_KEYS } from "@/config/app-config";

function makeClient(baseURL: string): AxiosInstance {
  const instance = axios.create({ baseURL, withCredentials: false });

  instance.interceptors.request.use((config) => {
    if (typeof window !== "undefined") {
      const token = window.localStorage.getItem(STORAGE_KEYS.accessToken);
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  });

  instance.interceptors.response.use(
    (res) => res,
    (error) => {
      if (typeof window !== "undefined" && error.response?.status === 401) {
        // soft-clear and bounce to login
        window.localStorage.removeItem(STORAGE_KEYS.accessToken);
        window.localStorage.removeItem(STORAGE_KEYS.user);
        if (!window.location.pathname.startsWith("/auth")) {
          window.location.href = "/auth/v2/login";
        }
      }
      return Promise.reject(error);
    },
  );

  return instance;
}

export const authApi = makeClient(SERVICE_URLS.auth);
export const catalogApi = makeClient(SERVICE_URLS.catalog);
export const orderApi = makeClient(SERVICE_URLS.order);
export const aiApi = makeClient(SERVICE_URLS.ai);
export const analyticsApi = makeClient(SERVICE_URLS.analytics);
export const storageApi = makeClient(SERVICE_URLS.storage);

export type ApiError = {
  error: string;
  message: string;
  details?: unknown;
};

export function extractErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (axios.isAxiosError<ApiError>(err)) {
    return err.response?.data?.message ?? err.message ?? fallback;
  }
  return fallback;
}
