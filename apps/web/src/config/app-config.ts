import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "Shoptimal",
  version: packageJson.version,
  copyright: `© ${currentYear}, Shoptimal.`,
  meta: {
    title: "Shoptimal — AI-powered commerce through messengers",
    description:
      "Sell through WhatsApp, Instagram, and Telegram with an AI agent that knows your catalog.",
  },
};

export const SERVICE_URLS = {
  auth:
    process.env.NEXT_PUBLIC_AUTH_URL ??
    "https://auth.shoptimal.holy-water.app",
  catalog:
    process.env.NEXT_PUBLIC_CATALOG_URL ??
    "https://catalog.shoptimal.holy-water.app",
  order:
    process.env.NEXT_PUBLIC_ORDER_URL ??
    "https://order.shoptimal.holy-water.app",
  ai:
    process.env.NEXT_PUBLIC_AI_URL ??
    "https://ai.shoptimal.holy-water.app",
  analytics:
    process.env.NEXT_PUBLIC_ANALYTICS_URL ??
    "https://analytics.shoptimal.holy-water.app",
  storage:
    process.env.NEXT_PUBLIC_STORAGE_URL ??
    "https://storage.shoptimal.holy-water.app",
};

export const STORAGE_KEYS = {
  accessToken: "shoptimal_access_token",
  user: "shoptimal_user",
};
