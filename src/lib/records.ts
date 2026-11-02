// The only SQL the seal runs (specs/02-lookup-api R5). Every table, column and expression here is
// listed in specs/reference/gami-app-contract.md; gami-app owns them, and a change there changes both.
import type { Pool } from "../db.js";

export interface RecordRow {
  id: string;
  institution_id: number;
  /**
   * `subject.file_hash` read out of `data` by Postgres, so the signed GPR itself never leaves the
   * database: null when `data` is not JSON, "" when it is JSON without a string-like subject.file_hash.
   */
  subject_hash: string | null;
  status: string;
  file_hash: string | null;
  embed_domains: string[] | null;
}

/** Statuses of a published record. An allow-list, so a status gami-app adds later is excluded (R7). */
export const PUBLISHED_STATUSES = ["signed", "stamped", "upgraded"] as const;

/**
 * The lookup as SQL text and bind values, for a normalised "sha256:<hex>". Uses gami-app's
 * gprs_file_hash_idx. Values are always bind parameters. Exported so a test can EXPLAIN exactly what runs.
 *
 * One row per institution and stored subject hash (R5a): rows that agree on both decide the same
 * thing, so a bulk re-import that left many copies of a record still returns one. A valid and an
 * inconsistent row differ in subject_hash, so neither can hide the other. pg_input_is_valid keeps
 * one non-JSON `data` from failing the whole lookup.
 */
export function recordQuery(hash: string): { text: string; values: unknown[] } {
  return {
    text: `SELECT DISTINCT ON (g.institution_id, subject_hash)
                  g.id, g.institution_id, g.status, g.file_hash, i.embed_domains,
                  CASE WHEN pg_input_is_valid(g.data, 'jsonb')
                       THEN coalesce(g.data::jsonb #>> '{subject,file_hash}', '') END AS subject_hash
             FROM gprs g
             JOIN institutions i ON i.id = g.institution_id
            WHERE g.status = ANY($1::text[]) AND g.file_hash = $2
            ORDER BY g.institution_id, subject_hash, g.id`,
    values: [PUBLISHED_STATUSES, hash],
  };
}

/** Rows for this file hash, joined to their institution's website list. */
export async function findRecordRows(pool: Pool, hash: string): Promise<RecordRow[]> {
  const query = recordQuery(hash);
  const { rows } = await pool.query<RecordRow>(query.text, query.values);
  return rows;
}
