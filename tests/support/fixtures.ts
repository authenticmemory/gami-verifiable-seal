// Test-owned fixture rows (specs/testing.md rules 1–3). Written through the OWNER connection, never
// the service's read-only pool; every row is tracked and deleted in cleanup(). Hashes and file ids are
// random per run, so no assertion can depend on the sample data in db/02-fixture-seed.sql.
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { TEST_DATABASE_URL } from "./env.js";

export function randomHash(): string {
  return `sha256:${randomBytes(32).toString("hex")}`;
}

export function randomFileId(): string {
  return `TEST-${randomUUID()}`;
}

export interface RecordFixture {
  institutionId: number;
  status?: string;
  /** The gprs.file_hash column. */
  hash: string;
  /** subject.file_hash inside data; defaults to `hash`. */
  subjectHash?: string;
  fileId?: string;
  created?: string;
  /** Replace data entirely (e.g. with invalid JSON). */
  rawData?: string;
}

export class Fixtures {
  readonly owner = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
  readonly #institutions: number[] = [];
  readonly #records: string[] = [];

  async institution(embedDomains: string[] | null): Promise<number> {
    const { rows } = await this.owner.query<{ id: number }>(
      "INSERT INTO institutions (name, embed_domains) VALUES ($1, $2) RETURNING id",
      [`seal-test-${randomUUID()}`, embedDomains],
    );
    const id = rows[0]!.id;
    this.#institutions.push(id);
    return id;
  }

  async setDomains(institutionId: number, embedDomains: string[] | null): Promise<void> {
    await this.owner.query("UPDATE institutions SET embed_domains = $2 WHERE id = $1", [institutionId, embedDomains]);
  }

  async record(f: RecordFixture): Promise<string> {
    const id = `urn:uuid:${randomUUID()}`;
    const created = f.created ?? "2026-01-01T00:00:00Z";
    const data = f.rawData ?? JSON.stringify({
      id,
      subject: {
        file_hash: f.subjectHash ?? f.hash,
        filename: "test.jpg",
        metadata: f.fileId ? { memarc_file_id: f.fileId } : {},
      },
      proof: { created, key_id: "did:web:test.example#key-1" },
    });
    await this.owner.query(
      `INSERT INTO gprs (id, institution_id, data, status, file_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, f.institutionId, data, f.status ?? "stamped", f.hash, created],
    );
    this.#records.push(id);
    return id;
  }

  async cleanup(): Promise<void> {
    try {
      if (this.#records.length) await this.owner.query("DELETE FROM gprs WHERE id = ANY($1)", [this.#records]);
      if (this.#institutions.length) {
        await this.owner.query("DELETE FROM institutions WHERE id = ANY($1)", [this.#institutions]);
      }
    } finally {
      await this.owner.end();
    }
  }
}
