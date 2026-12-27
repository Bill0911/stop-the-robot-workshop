import { randomBytes } from "node:crypto";

function number(value, fallback, name) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${name} must be a whole number above 0.`);
  return parsed;
}

export function readConfig(env) {
  return {
    port: number(env.PORT, 8788, "PORT"),
    host: env.HOST || "127.0.0.1",
    code: env.WORKSHOP_CODE?.trim() || "demo",
    adminKey: env.ADMIN_KEY?.trim() || randomBytes(5).toString("hex"),
    adminKeyIsRandom: !env.ADMIN_KEY?.trim(),
    voice: {
      baseUrl: env.LLM_BASE_URL?.trim() || "https://openrouter.ai/api/v1",
      apiKey: env.LLM_API_KEY?.trim() || "",
      model: env.LLM_MODEL?.trim() || "qwen/qwen3-30b-a3b-instruct-2507",
      perMinute: number(env.LLM_RPM, 800, "LLM_RPM"),
      maxCalls: number(env.MAX_LLM_CALLS, 12000, "MAX_LLM_CALLS"),
    },
  };
}
