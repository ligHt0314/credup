import dotenv from "dotenv";

dotenv.config();

export interface AppConfig {
  port: number;
  corsOrigin: string;
  logLevel: string;
  persistenceMode: "auto" | "prisma" | "memory";
  databaseUrl: string | undefined;
  posthogApiKey: string | undefined;
  posthogHost: string;
  llmProvider: string | undefined;
  llmApiKey: string | undefined;
}

export function loadConfig(): AppConfig {
  const modeRaw = (process.env.PERSISTENCE_MODE ?? "auto").toLowerCase();
  const persistenceMode: AppConfig["persistenceMode"] =
    modeRaw === "prisma" || modeRaw === "memory" ? modeRaw : "auto";

  return {
    port: Number(process.env.API_PORT ?? 4000),
    corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
    logLevel: process.env.LOG_LEVEL ?? "info",
    persistenceMode,
    databaseUrl: process.env.DATABASE_URL,
    posthogApiKey: process.env.POSTHOG_API_KEY || undefined,
    posthogHost: process.env.POSTHOG_HOST ?? "https://app.posthog.com",
    llmProvider: process.env.LLM_PROVIDER || undefined,
    llmApiKey: process.env.LLM_API_KEY || undefined,
  };
}
