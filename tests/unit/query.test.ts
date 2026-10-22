// Input rules (specs/02-lookup-api R1–R4; validation A3–A5).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normaliseHash } from "../../src/lib/hash.js";
import { MAX_FILE_ID, parseBadgeQuery } from "../../src/lib/query.js";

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
  it("takes a hash alone", () => {
    assert.deepEqual(q(`hash=sha256:${HEX}`), { hash: `sha256:${HEX}` });
  });

  it("takes a file id alone, trimmed and case kept", () => {
    assert.deepEqual(q("file_id=%20File-1001%20"), { fileId: "File-1001" });
  });

  it("takes both", () => {
    assert.deepEqual(q(`hash=${HEX}&file_id=F1`), { hash: `sha256:${HEX}`, fileId: "F1" });
  });

  it(`accepts a file id of ${MAX_FILE_ID} characters and refuses ${MAX_FILE_ID + 1}`, () => {
    assert.deepEqual(q(`file_id=${"x".repeat(MAX_FILE_ID)}`), { fileId: "x".repeat(MAX_FILE_ID) });
    assert.equal(q(`file_id=${"x".repeat(MAX_FILE_ID + 1)}`), null);
  });

  it("refuses an invalid hash even when a valid file id is given", () => {
    assert.equal(q("hash=nothex&file_id=F1"), null);
  });

  it("refuses no keys, empty keys and archival_id alone", () => {
    for (const s of ["", "hash=&file_id=", "file_id=%20%20", "archival_id=A-1", "other=1"]) {
      assert.equal(q(s), null, s);
    }
  });

  it("uses the first value of a repeated parameter", () => {
    assert.deepEqual(q(`hash=${HEX}&hash=nothex`), { hash: `sha256:${HEX}` });
    assert.equal(q(`hash=nothex&hash=${HEX}`), null);
  });

  it("ignores other parameters", () => {
    assert.deepEqual(q(`hash=${HEX}&archival_id=A-1&lang=de`), { hash: `sha256:${HEX}` });
  });
});
