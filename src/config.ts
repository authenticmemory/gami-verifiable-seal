// Configuration, read once at startup and frozen (specs/01-foundation R2, R3).
//
// A bad configuration must stop the process here rather than surface at the first request: that
// request comes from a stranger's page, where every failure is deliberately silent. Nothing outside
// this module reads process.env.

export interface Config {
  readonly databaseUrl: string;
  readonly port: number;
  readonly nodeEnv: string;
  /** Let localhost pages show the seal (local testing only). */
  readonly embedAllowLocalhost: boolean;
  /** Take the client IP from X-Forwarded-For (only behind our own reverse proxy). */
  readonly trustProxy: boolean;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

type Env = Readonly<Record<string, string | undefined>>;

export function loadConfig(env: Env = process.env): Config {
  return Object.freeze({
    databaseUrl: databaseUrl(env.DATABASE_URL),
    port: port(env.PORT),
    // The image sets NODE_ENV=production; absent means production too, the stricter reading.
    nodeEnv: env.NODE_ENV?.trim() || "production",
    embedAllowLocalhost: bool("EMBED_ALLOW_LOCALHOST", env.EMBED_ALLOW_LOCALHOST),
    trustProxy: bool("TRUST_PROXY", env.TRUST_PROXY),
  });
}

function databaseUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) throw new ConfigError("DATABASE_URL is required");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError("DATABASE_URL is not a valid URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new ConfigError("DATABASE_URL must start with postgres:// or postgresql://");
  }
  return value;
}

function port(raw: string | undefined): number {
  const value = raw?.trim();
  if (!value) return 3000;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(n) || n < 1 || n > 65535) {
    throw new ConfigError("PORT must be an integer from 1 to 65535");
  }
  return n;
}

function bool(name: string, raw: string | undefined): boolean {
  const value = raw?.trim();
  if (!value) return false;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new ConfigError(`${name} must be "true" or "false"`);
}

/** The config as it may be logged: the database password replaced by "***" (R3). */
export function redactedConfig(config: Config): Record<string, unknown> {
  return { ...config, databaseUrl: redactUrl(config.databaseUrl) };
}

function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.password) url.password = "***";
    return url.toString();
  } catch {
    return "***";
  }
}
