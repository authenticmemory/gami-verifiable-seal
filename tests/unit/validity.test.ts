// Which record a seal stands for (specs/02-lookup-api R7–R11; validation A8–A12).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RecordRow } from "../../src/lib/records.js";
import { decide } from "../../src/lib/validity.js";

const H = (c: string) => `sha256:${c.repeat(64)}`;

function row(over: Partial<RecordRow> & { subjectHash?: string; created?: string | null } = {}): RecordRow {
  const fileHash = over.file_hash === undefined ? H("a") : over.file_hash;
  const doc = {
    id: over.id ?? "r1",
    subject: { file_hash: over.subjectHash ?? fileHash, metadata: {} },
    proof: over.created === null ? {} : { created: over.created ?? "2026-01-01T00:00:00Z" },
  };
  return {
    id: "r1",
    institution_id: 1,
    status: "stamped",
    created_at: "2026-01-01T00:00:00Z",
    embed_domains: ["a.example"],
    data: JSON.stringify(doc),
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
    assert.equal(decide([row({ id: "bad", subjectHash: H("b") })], report), null);
    assert.deepEqual(reported.map(([id]) => id), ["bad"]);
  });

  it("the comparison normalises case and prefix on both sides", () => {
    const upper = row({ file_hash: H("A").replace("sha256:", "SHA256:"), subjectHash: "a".repeat(64) });
    assert.deepEqual(decide([upper]), { hash: H("a"), embedDomains: ["a.example"] });
  });

  for (const [name, over] of [
    ["unparseable data", { data: "{not json" }],
    ["data that is JSON but not an object", { data: "42" }],
    ["data without subject", { data: JSON.stringify({ proof: {} }) }],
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

  it("one corrupt row does not hide a valid row for the same key", () => {
    const { reported, report } = collect();
    const answer = decide([row({ id: "bad", data: "{" }), row({ id: "good" })], report);
    assert.deepEqual(answer, { hash: H("a"), embedDomains: ["a.example"] });
    assert.equal(reported.length, 1);
  });
});

describe("decide — which record wins", () => {
  it("the earliest proof.created wins, whatever the input order", () => {
    const later = row({ id: "r-late", file_hash: H("b"), created: "2026-03-01T00:00:00Z", embed_domains: ["late.example"] });
    const earlier = row({ id: "r-early", file_hash: H("c"), created: "2026-02-01T00:00:00Z", embed_domains: ["early.example"] });
    assert.deepEqual(decide([later, earlier]), { hash: H("c"), embedDomains: ["early.example"] });
    assert.deepEqual(decide([earlier, later]), { hash: H("c"), embedDomains: ["early.example"] });
  });

  it("falls back to created_at when proof.created is missing or unparseable", () => {
    const noProof = row({ id: "r1", file_hash: H("b"), created: null, created_at: "2026-01-05T00:00:00Z" });
    const badProof = row({ id: "r2", file_hash: H("c"), created: "yesterday", created_at: "2026-01-04T00:00:00Z" });
    const withProof = row({ id: "r3", file_hash: H("d"), created: "2026-01-06T00:00:00Z" });
    assert.equal(decide([noProof, badProof, withProof])!.hash, H("c"));
  });

  it("a record with no usable time loses to one with a time", () => {
    const timeless = row({ id: "r0", file_hash: H("b"), created: null, created_at: "never" });
    const timed = row({ id: "r9", file_hash: H("c"), created: "2030-01-01T00:00:00Z" });
    assert.equal(decide([timeless, timed])!.hash, H("c"));
  });

  it("ties go to the smaller id", () => {
    const b = row({ id: "urn:b", file_hash: H("b") });
    const a = row({ id: "urn:a", file_hash: H("c") });
    assert.equal(decide([b, a])!.hash, H("c"));
  });

  it("a file id matching two hashes answers with the earliest, and only its institutions' websites count", () => {
    const first = row({ id: "r1", institution_id: 1, file_hash: H("b"), created: "2026-01-01T00:00:00Z", embed_domains: ["first.example"] });
    const reimport = row({ id: "r2", institution_id: 2, file_hash: H("c"), created: "2026-06-01T00:00:00Z", embed_domains: ["other.example"] });
    assert.deepEqual(decide([reimport, first]), { hash: H("b"), embedDomains: ["first.example"] });
  });
});

describe("decide — websites", () => {
  it("unions the websites of every institution holding the record, without duplicates", () => {
    const answer = decide([
      row({ id: "r1", institution_id: 1, embed_domains: ["a.example", "*.museum.example"] }),
      row({ id: "r2", institution_id: 2, embed_domains: ["b.example", "a.example"], created: "2026-05-01T00:00:00Z" }),
    ]);
    assert.deepEqual(answer!.embedDomains.sort(), ["*.museum.example", "a.example", "b.example"]);
  });

  it("NULL and empty lists contribute nothing; a record with no websites still has an answer", () => {
    assert.deepEqual(decide([row({ embed_domains: null })]), { hash: H("a"), embedDomains: [] });
    assert.deepEqual(decide([row({ embed_domains: [] })]), { hash: H("a"), embedDomains: [] });
  });

  it("an unpublished row's institution does not add its websites", () => {
    const answer = decide([
      row({ id: "r1", embed_domains: ["a.example"] }),
      row({ id: "r2", institution_id: 2, status: "unsigned", embed_domains: ["sneaky.example"] }),
    ]);
    assert.deepEqual(answer!.embedDomains, ["a.example"]);
  });
});
