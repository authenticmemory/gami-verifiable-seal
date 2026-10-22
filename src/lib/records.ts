// The only SQL the seal runs (specs/02-lookup-api R5, R6). Every table, column and expression here is
// listed in specs/reference/gami-app-contract.md; gami-app owns them, and a change there changes both.
import type { Pool } from "../db.js";
import type { EmbedKeys } from "./query.js";

export interface RecordRow {
  id: string;
  institution_id: number;
  data: string;
  status: string;
  file_hash: string | null;
  created_at: string;
  embed_domains: string[] | null;
}

/** Statuses of a published record. An allow-list, so a status gami-app adds later is excluded (R7). */
export const PUBLISHED_STATUSES = ["signed", "stamped", "upgraded"] as const;

// Must stay byte-for-byte gami-app's idx_gprs_memarc_file_id expression, or Postgres scans every row
// of gprs instead of using the index. The stored key name is data and is not renamed.
const FILE_ID_EXPR = "((((g.data)::jsonb -> 'subject') -> 'metadata') ->> 'memarc_file_id')";

/**
 * The lookup as SQL text and bind values. Both keys combine with AND, so a hash and a file id of
 * different records match nothing (R6). Values are always bind parameters. null when there is no key:
 * never query the whole table. Exported so a test can EXPLAIN exactly what runs.
 */
export function recordQuery(keys: EmbedKeys): { text: string; values: unknown[] } | null {
  const values: unknown[] = [PUBLISHED_STATUSES];
  const conditions = ["g.status = ANY($1::text[])"];
  if (keys.hash) {
    values.push(keys.hash);
    conditions.push(`g.file_hash = $${values.length}`);
  }
  if (keys.fileId) {
    values.push(keys.fileId);
    conditions.push(`${FILE_ID_EXPR} = $${values.length}`);
  }
  if (values.length === 1) return null;

  return {
    text: `SELECT g.id, g.institution_id, g.data, g.status, g.file_hash, g.created_at, i.embed_domains
             FROM gprs g
             JOIN institutions i ON i.id = g.institution_id
            WHERE ${conditions.join(" AND ")}`,
    values,
  };
}

/** Rows matching the keys, joined to their institution's website list. */
export async function findRecordRows(pool: Pool, keys: EmbedKeys): Promise<RecordRow[]> {
  const query = recordQuery(keys);
  if (!query) return [];
  const { rows } = await pool.query<RecordRow>(query.text, query.values);
  return rows;
}
