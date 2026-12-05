import { ConfigError } from "../errors/app.error.ts";

export interface Config {
  port: number;
  paymentUrl: string;
}

/** Reads the config from the environment. A broken value fails startup, with the parse error as the cause. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const port = Number(env["PORT"] ?? "3000");
  if (!Number.isInteger(port))
    throw new ConfigError(`PORT must be an integer, got "${env["PORT"]}"`);
  try {
    const paymentUrl = new URL(env["PAYMENT_URL"] ?? "http://localhost:4000").toString();
    return { port, paymentUrl };
  } catch (error) {
    throw new ConfigError("PAYMENT_URL is not a valid URL", { cause: error });
  }
}
