import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigError, loadConfig, redactedConfig } from "../../src/config.js";

const DB = "postgres://gami_seal_ro:s3cret@db.internal:5432/gami";
const V = "https://verify.authenticmemory.org";
const BASE = { DATABASE_URL: DB, VERIFIER_BASE_URL: V };

describe("loadConfig", () => {
  it("applies every default when only the required variables are set", () => {
    const config = loadConfig(BASE);
    assert.deepEqual({ ...config }, {
      databaseUrl: DB,
      verifierBaseUrl: V,
      port: 3000,
      nodeEnv: "production",
      embedAllowLocalhost: false,
      trustProxy: false,
    });
  });

  it("returns a frozen object", () => {
    assert.ok(Object.isFrozen(loadConfig(BASE)));
  });

  it("reads every variable", () => {
    const config = loadConfig({
      DATABASE_URL: ` ${DB} `,
      VERIFIER_BASE_URL: "https://verify.example/sub/path",
      PORT: "8080",
      NODE_ENV: "development",
      EMBED_ALLOW_LOCALHOST: "true",
      TRUST_PROXY: "true",
    });
    assert.equal(config.databaseUrl, DB);
    assert.equal(config.port, 8080);
    assert.equal(config.nodeEnv, "development");
    assert.equal(config.embedAllowLocalhost, true);
    assert.equal(config.trustProxy, true);
    assert.equal(config.verifierBaseUrl, "https://verify.example/sub/path");
  });

  it("accepts the postgresql:// scheme", () => {
    assert.equal(loadConfig({ ...BASE, DATABASE_URL: "postgresql://u:p@h/d" }).databaseUrl, "postgresql://u:p@h/d");
  });

  const refusals: Array<[string, Record<string, string>, RegExp]> = [
    ["missing DATABASE_URL", {}, /DATABASE_URL is required/],
    ["empty DATABASE_URL", { DATABASE_URL: "  " }, /DATABASE_URL is required/],
    ["unparseable DATABASE_URL", { DATABASE_URL: "not a url" }, /DATABASE_URL is not a valid URL/],
    ["non-postgres DATABASE_URL", { DATABASE_URL: "mysql://u:p@h/d" }, /DATABASE_URL must start with postgres/],
    ["PORT 0", { ...BASE, PORT: "0" }, /PORT must be/],
    ["PORT 65536", { ...BASE, PORT: "65536" }, /PORT must be/],
    ["PORT not a number", { ...BASE, PORT: "abc" }, /PORT must be/],
    ["PORT fractional", { ...BASE, PORT: "80.5" }, /PORT must be/],
    ["PORT negative", { ...BASE, PORT: "-1" }, /PORT must be/],
    ["EMBED_ALLOW_LOCALHOST=yes", { ...BASE, EMBED_ALLOW_LOCALHOST: "yes" }, /EMBED_ALLOW_LOCALHOST must be "true" or "false"/],
    ["EMBED_ALLOW_LOCALHOST=1", { ...BASE, EMBED_ALLOW_LOCALHOST: "1" }, /EMBED_ALLOW_LOCALHOST must be/],
    ["TRUST_PROXY=TRUE", { ...BASE, TRUST_PROXY: "TRUE" }, /TRUST_PROXY must be "true" or "false"/],
  ];
  for (const [name, env, message] of refusals) {
    it(`refuses ${name}`, () => {
      assert.throws(() => loadConfig(env), (e: unknown) => e instanceof ConfigError && message.test(e.message));
    });
  }

  it("never puts the database password into a refusal message", () => {
    assert.throws(() => loadConfig({ ...BASE, DATABASE_URL: "mysql://u:s3cret@h/d" }), (e: unknown) =>
      e instanceof ConfigError && !e.message.includes("s3cret"));
  });
});

describe("VERIFIER_BASE_URL (phase 03 R7)", () => {
  const verifier = (value: string | undefined, env: Record<string, string> = {}) =>
    loadConfig({ DATABASE_URL: DB, ...(value === undefined ? {} : { VERIFIER_BASE_URL: value }), ...env }).verifierBaseUrl;
  const refuses = (value: string | undefined, message: RegExp, env: Record<string, string> = {}) =>
    assert.throws(() => verifier(value, env), (e: unknown) => e instanceof ConfigError && message.test(e.message));

  it("accepts https with or without a path, trimmed", () => {
    assert.equal(verifier(" https://verify.authenticmemory.org "), "https://verify.authenticmemory.org");
    assert.equal(verifier("https://example.org/verify"), "https://example.org/verify");
  });

  it("is required", () => {
    refuses(undefined, /VERIFIER_BASE_URL is required/);
    refuses("  ", /VERIFIER_BASE_URL is required/);
  });

  it("refuses a trailing slash, a query, a fragment, credentials, garbage", () => {
    refuses("https://verify.example/", /must not end with a slash/);
    refuses("https://verify.example/verify/", /must not end with a slash/);
    refuses("https://verify.example?x=1", /query or fragment/);
    refuses("https://verify.example?", /query or fragment/);
    refuses("https://verify.example#top", /query or fragment/);
    refuses("https://user:pw@verify.example", /credentials/);
    refuses("verify.example", /not a valid URL/);
  });

  it("refuses http in production, even for localhost", () => {
    refuses("http://verify.example", /must be https/);
    refuses("http://localhost:3000/verify", /must be https/, { NODE_ENV: "production" });
    refuses("javascript:alert(1)", /must be https/);
  });

  it("accepts http://localhost only for local testing", () => {
    assert.equal(verifier("http://localhost:3000/verify", { NODE_ENV: "development" }), "http://localhost:3000/verify");
    assert.equal(verifier("http://127.0.0.1:3000/verify", { EMBED_ALLOW_LOCALHOST: "true" }), "http://127.0.0.1:3000/verify");
    refuses("http://verify.example", /must be https/, { NODE_ENV: "development" });
  });
});

describe("redactedConfig", () => {
  it("replaces the password and keeps the rest", () => {
    const shown = redactedConfig(loadConfig(BASE));
    assert.equal(shown.databaseUrl, "postgres://gami_seal_ro:***@db.internal:5432/gami");
    assert.ok(!JSON.stringify(shown).includes("s3cret"));
    assert.equal(shown.port, 3000);
  });

  it("leaves a URL without a password unchanged", () => {
    assert.equal(redactedConfig(loadConfig({ ...BASE, DATABASE_URL: "postgres://h/d" })).databaseUrl, "postgres://h/d");
  });
});
