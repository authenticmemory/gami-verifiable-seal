// Whether a seal may stand for the rows of one hash lookup (specs/02-lookup-api R7–R11; validation A8–A11).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RecordRow } from "../../src/lib/records.js";
import { decide } from "../../src/lib/validity.js";

const H = (c: string) => `sha256:${c.repeat(64)}`;

// subject_hash is what the query reads out of data (records.ts); by default it agrees with the row.
function row(over: Partial<RecordRow> = {}): RecordRow {
  const fileHash = over.file_hash === undefined ? H("a") : over.file_hash;
  return {
    id: "r1",
    institution_id: 1,
    status: "stamped",
    embed_domains: ["a.example"],
    subject_hash: fileHash,
    ...over,
    file_hash: fileHash,
  };
}

function collect() {
  const reported: Array<[string, string]> = [];
  return { reported, report: (id: string, reason: string) => { reported.push([id, reason]); } };
}

describe("decide — validity", () => {
  for (const status of ["signed", "stamped", "upgraded"]) {
    it(`a ${status} record gives a seal`, () => {
      assert.deepEqual(decide([row({ status })]), { hash: H("a"), embedDomains: ["a.example"] });
    });
  }

  for (const status of ["unsigned", "revoked", "STAMPED", ""]) {
    it(`status "${status}" gives no seal and is not reported`, () => {
      const { reported, report } = collect();
      assert.equal(decide([row({ status })], report), null);
      assert.deepEqual(reported, []);
    });
  }

  it("no rows, no seal", () => {
    assert.equal(decide([]), null);
  });

  it("subject.file_hash disagreeing with the row: no seal, reported by id", () => {
    const { reported, report } = collect();
    assert.equal(decide([row({ id: "bad", subject_hash: H("b") })], report), null);
    assert.deepEqual(reported.map(([id]) => id), ["bad"]);
  });

  it("the comparison normalises case and prefix on both sides", () => {
    const upper = row({ file_hash: H("A").replace("sha256:", "SHA256:"), subject_hash: "a".repeat(64) });
    assert.deepEqual(decide([upper]), { hash: H("a"), embedDomains: ["a.example"] });
  });

  for (const [name, over] of [
    ["data that is not JSON (subject_hash null)", { subject_hash: null }],
    ["data without subject.file_hash (subject_hash \"\")", { subject_hash: "" }],
    ["an empty file_hash column", { file_hash: "" }],
    ["a null file_hash column", { file_hash: null }],
    ["a malformed file_hash column", { file_hash: "sha256:xyz" }],
  ] as const) {
    it(`${name}: skipped and reported`, () => {
      const { reported, report } = collect();
      assert.equal(decide([row({ id: "bad", ...over })], report), null);
      assert.equal(reported.length, 1);
      assert.equal(reported[0]![0], "bad");
    });
  }

  it("one corrupt row does not hide a valid row for the same hash", () => {
    const { reported, report } = collect();
    const answer = decide([row({ id: "bad", subject_hash: null }), row({ id: "good" })], report);
    assert.deepEqual(answer, { hash: H("a"), embedDomains: ["a.example"] });
    assert.equal(reported.length, 1);
  });
});

describe("decide — websites", () => {
  it("unions the websites of every institution holding the record, without duplicates", () => {
    const answer = decide([
      row({ id: "r1", institution_id: 1, embed_domains: ["a.example", "*.museum.example"] }),
      row({ id: "r2", institution_id: 2, embed_domains: ["b.example", "a.example"] }),
    ]);
    assert.deepEqual(answer!.embedDomains.sort(), ["*.museum.example", "a.example", "b.example"]);
  });

  it("NULL and empty lists contribute nothing; a record with no websites still has an answer", () => {
    assert.deepEqual(decide([row({ embed_domains: null })]), { hash: H("a"), embedDomains: [] });
    assert.deepEqual(decide([row({ embed_domains: [] })]), { hash: H("a"), embedDomains: [] });
  });

  it("an inconsistent row's institution does not add its websites", () => {
    const answer = decide([
      row({ id: "r1", embed_domains: ["a.example"] }),
      row({ id: "r2", institution_id: 2, subject_hash: H("b"), embed_domains: ["sneaky.example"] }),
    ]);
    assert.deepEqual(answer!.embedDomains, ["a.example"]);
  });

  it("an unpublished row's institution does not add its websites", () => {
    const answer = decide([
      row({ id: "r1", embed_domains: ["a.example"] }),
      row({ id: "r2", institution_id: 2, status: "unsigned", embed_domains: ["sneaky.example"] }),
    ]);
    assert.deepEqual(answer!.embedDomains, ["a.example"]);
  });
});
