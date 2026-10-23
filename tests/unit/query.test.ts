// Input rules (specs/02-lookup-api R1–R4; validation A3–A5).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normaliseHash } from "../../src/lib/hash.js";
import { parseBadgeQuery } from "../../src/lib/query.js";

const HEX = "ab".repeat(32);
const q = (s: string) => parseBadgeQuery(new URLSearchParams(s));

describe("normaliseHash", () => {
  it("accepts bare hex, the sha256: prefix, any case, surrounding spaces", () => {
    for (const input of [HEX, `sha256:${HEX}`, `SHA256:${HEX.toUpperCase()}`, `  sha256:${HEX}\n`]) {
      assert.equal(normaliseHash(input), `sha256:${HEX}`, input);
    }
  });

  it("rejects wrong lengths, non-hex, other algorithms and empty input", () => {
    for (const input of ["", "sha256:", HEX.slice(1), `${HEX}a`, `${HEX.slice(1)}g`, `sha512:${HEX}`, `sha256: ${HEX}`]) {
      assert.equal(normaliseHash(input), null, input);
    }
  });
});

describe("parseBadgeQuery", () => {
  it("returns the normalised hash, with or without the prefix", () => {
    assert.equal(q(`hash=sha256:${HEX}`), `sha256:${HEX}`);
    assert.equal(q(`hash=${HEX.toUpperCase()}`), `sha256:${HEX}`);
    assert.equal(q(`hash=%20${HEX}%20`), `sha256:${HEX}`);
  });

  it("refuses a missing, empty or malformed hash", () => {
    for (const s of ["", "hash=", "hash=%20%20", "hash=nothex", `hash=${HEX.slice(1)}`]) {
      assert.equal(q(s), null, s);
    }
  });

  it("does not look up by file_id or archival_id: without a hash there is no key", () => {
    for (const s of ["file_id=FILE-1001", "archival_id=A-1", "file_id=F1&archival_id=A-1"]) {
      assert.equal(q(s), null, s);
    }
  });

  it("ignores other parameters next to a valid hash", () => {
    assert.equal(q(`hash=${HEX}&file_id=F1&archival_id=A-1&lang=de`), `sha256:${HEX}`);
  });

  it("uses the first value of a repeated parameter", () => {
    assert.equal(q(`hash=${HEX}&hash=nothex`), `sha256:${HEX}`);
    assert.equal(q(`hash=nothex&hash=${HEX}`), null);
  });
});
