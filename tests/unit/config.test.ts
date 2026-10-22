import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigError, loadConfig, redactedConfig } from "../../src/config.js";

const DB = "postgres://gami_seal_ro:s3cret@db.internal:5432/gami";

describe("loadConfig", () => {
  it("applies every default when only DATABASE_URL is set", () => {
    const config = loadConfig({ DATABASE_URL: DB });
    assert.deepEqual({ ...config }, {
      databaseUrl: DB,
      port: 3000,
      nodeEnv: "production",
      embedAllowLocalhost: false,
      trustProxy: false,
    });
  });

  it("returns a frozen object", () => {
    assert.ok(Object.isFrozen(loadConfig({ DATABASE_URL: DB })));
  });

  it("reads every variable", () => {
    const config = loadConfig({
      DATABASE_URL: ` ${DB} `,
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
  });

  it("accepts the postgresql:// scheme", () => {
    assert.equal(loadConfig({ DATABASE_URL: "postgresql://u:p@h/d" }).databaseUrl, "postgresql://u:p@h/d");
  });

  const refusals: Array<[string, Record<string, string>, RegExp]> = [
    ["missing DATABASE_URL", {}, /DATABASE_URL is required/],
    ["empty DATABASE_URL", { DATABASE_URL: "  " }, /DATABASE_URL is required/],
    ["unparseable DATABASE_URL", { DATABASE_URL: "not a url" }, /DATABASE_URL is not a valid URL/],
    ["non-postgres DATABASE_URL", { DATABASE_URL: "mysql://u:p@h/d" }, /DATABASE_URL must start with postgres/],
    ["PORT 0", { DATABASE_URL: DB, PORT: "0" }, /PORT must be/],
    ["PORT 65536", { DATABASE_URL: DB, PORT: "65536" }, /PORT must be/],
    ["PORT not a number", { DATABASE_URL: DB, PORT: "abc" }, /PORT must be/],
    ["PORT fractional", { DATABASE_URL: DB, PORT: "80.5" }, /PORT must be/],
    ["PORT negative", { DATABASE_URL: DB, PORT: "-1" }, /PORT must be/],
    ["EMBED_ALLOW_LOCALHOST=yes", { DATABASE_URL: DB, EMBED_ALLOW_LOCALHOST: "yes" }, /EMBED_ALLOW_LOCALHOST must be "true" or "false"/],
    ["EMBED_ALLOW_LOCALHOST=1", { DATABASE_URL: DB, EMBED_ALLOW_LOCALHOST: "1" }, /EMBED_ALLOW_LOCALHOST must be/],
    ["TRUST_PROXY=TRUE", { DATABASE_URL: DB, TRUST_PROXY: "TRUE" }, /TRUST_PROXY must be "true" or "false"/],
  ];
  for (const [name, env, message] of refusals) {
    it(`refuses ${name}`, () => {
      assert.throws(() => loadConfig(env), (e: unknown) => e instanceof ConfigError && message.test(e.message));
    });
  }

  it("never puts the database password into a refusal message", () => {
    assert.throws(() => loadConfig({ DATABASE_URL: "mysql://u:s3cret@h/d" }), (e: unknown) =>
      e instanceof ConfigError && !e.message.includes("s3cret"));
  });
});

describe("redactedConfig", () => {
  it("replaces the password and keeps the rest", () => {
    const shown = redactedConfig(loadConfig({ DATABASE_URL: DB }));
    assert.equal(shown.databaseUrl, "postgres://gami_seal_ro:***@db.internal:5432/gami");
    assert.ok(!JSON.stringify(shown).includes("s3cret"));
    assert.equal(shown.port, 3000);
  });

  it("leaves a URL without a password unchanged", () => {
    assert.equal(redactedConfig(loadConfig({ DATABASE_URL: "postgres://h/d" })).databaseUrl, "postgres://h/d");
  });
});
