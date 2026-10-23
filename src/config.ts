// Configuration, read once at startup and frozen (specs/01-foundation R2, R3).
//
// A bad configuration must stop the process here rather than surface at the first request: that
// request comes from a stranger's page, where every failure is deliberately silent. Nothing outside
// this module reads process.env.

export interface Config {
  readonly databaseUrl: string;
  readonly port: number;
  readonly nodeEnv: string;
  /** Public verifier base the seal links to, no trailing slash: <base>/r/<hex> (phase 03 R7). */
  readonly verifierBaseUrl: string;
  /** Let localhost pages show the seal (local testing only). */
  readonly embedAllowLocalhost: boolean;
  /** Take the client IP from CF-Connecting-IP / X-Forwarded-For (only behind Cloudflare + Caddy). */
  readonly trustProxy: boolean;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

type Env = Readonly<Record<string, string | undefined>>;

export function loadConfig(env: Env = process.env): Config {
  // The image sets NODE_ENV=production; absent means production too, the stricter reading.
  const nodeEnv = env.NODE_ENV?.trim() || "production";
  const embedAllowLocalhost = bool("EMBED_ALLOW_LOCALHOST", env.EMBED_ALLOW_LOCALHOST);
  return Object.freeze({
    databaseUrl: databaseUrl(env.DATABASE_URL),
    port: port(env.PORT),
    nodeEnv,
    // Local testing (development, or the explicit flag the local compose sets) may link to a verifier
    // on http://localhost; every other deployment links over https only.
    verifierBaseUrl: verifierBaseUrl(env.VERIFIER_BASE_URL, nodeEnv !== "production" || embedAllowLocalhost),
    embedAllowLocalhost,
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

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Absolute https URL, optionally with a path (local gami-app serves the verifier under /verify), with
 * no query, fragment, credentials or trailing slash, so "<base>/r/<hex>" is always well formed.
 */
function verifierBaseUrl(raw: string | undefined, allowLocalHttp: boolean): string {
  const value = raw?.trim();
  if (!value) throw new ConfigError("VERIFIER_BASE_URL is required");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError("VERIFIER_BASE_URL is not a valid URL");
  }
  const localHttp = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(localHttp && allowLocalHttp)) {
    throw new ConfigError(
      "VERIFIER_BASE_URL must be https (http only for localhost, when NODE_ENV is not production or EMBED_ALLOW_LOCALHOST=true)",
    );
  }
  if (url.search || url.hash || value.includes("?") || value.includes("#")) {
    throw new ConfigError("VERIFIER_BASE_URL must not have a query or fragment");
  }
  if (url.username || url.password) throw new ConfigError("VERIFIER_BASE_URL must not contain credentials");
  if (value.endsWith("/")) throw new ConfigError("VERIFIER_BASE_URL must not end with a slash");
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
