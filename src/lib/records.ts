// The only SQL the seal runs (specs/02-lookup-api R5). Every table, column and expression here is
// listed in specs/reference/gami-app-contract.md; gami-app owns them, and a change there changes both.
import type { Pool } from "../db.js";

export interface RecordRow {
  id: string;
  institution_id: number;
  data: string;
  status: string;
  file_hash: string | null;
  embed_domains: string[] | null;
}

/** Statuses of a published record. An allow-list, so a status gami-app adds later is excluded (R7). */
export const PUBLISHED_STATUSES = ["signed", "stamped", "upgraded"] as const;

/**
 * The lookup as SQL text and bind values, for a normalised "sha256:<hex>". Uses gami-app's
 * gprs_file_hash_idx. Values are always bind parameters. Exported so a test can EXPLAIN exactly what runs.
 */
export function recordQuery(hash: string): { text: string; values: unknown[] } {
  return {
    text: `SELECT g.id, g.institution_id, g.data, g.status, g.file_hash, i.embed_domains
             FROM gprs g
             JOIN institutions i ON i.id = g.institution_id
            WHERE g.status = ANY($1::text[]) AND g.file_hash = $2`,
    values: [PUBLISHED_STATUSES, hash],
  };
}

/** Rows for this file hash, joined to their institution's website list. */
export async function findRecordRows(pool: Pool, hash: string): Promise<RecordRow[]> {
  const query = recordQuery(hash);
  const { rows } = await pool.query<RecordRow>(query.text, query.values);
  return rows;
}
