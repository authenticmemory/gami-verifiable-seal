// Which record a seal stands for, and which websites may show it (specs/02-lookup-api R7–R11).
//
// Validity here is a DATABASE fact: a published status, and the hash inside the stored record agreeing
// with its row. No signature is checked (specs/decisions.md, "Validity trusts the database status"), so
// nothing in this service calls a record "verified". Ordering is ported from gami-app's primaryCandidate.
import { normaliseHash } from "./hash.js";
import { PUBLISHED_STATUSES, type RecordRow } from "./records.js";

export interface SealAnswer {
  /** The record's normalised file hash, for the verifier link. */
  hash: string;
  /** Union of embed_domains over the institutions holding this record. Empty = shown nowhere. */
  embedDomains: string[];
}

/** Called for a row the database disagrees with itself about, so an operator can look. */
export type InvalidRowReporter = (id: string, reason: string) => void;

interface ValidRow {
  row: RecordRow;
  fileHash: string;
  time: number;
}

const PUBLISHED = new Set<string>(PUBLISHED_STATUSES);

export function decide(rows: readonly RecordRow[], reportInvalid: InvalidRowReporter = () => {}): SealAnswer | null {
  const valid: ValidRow[] = [];
  for (const row of rows) {
    const checked = check(row);
    if (typeof checked === "string") {
      if (checked !== "unpublished") reportInvalid(row.id, checked);
      continue;
    }
    valid.push(checked);
  }

  const primary = earliest(valid);
  if (!primary) return null;

  // A file id can match several imports, or other institutions; only rows anchoring the same bytes
  // as the earliest record describe this object (R8).
  const same = valid.filter((v) => v.fileHash === primary.fileHash);
  const domains = new Set<string>();
  for (const { row } of same) {
    for (const d of row.embed_domains ?? []) if (typeof d === "string" && d) domains.add(d);
  }
  return { hash: primary.fileHash, embedDomains: [...domains] };
}

/** A valid row, or why it is not one. "unpublished" is ordinary and not reported. */
function check(row: RecordRow): ValidRow | string {
  if (!PUBLISHED.has(row.status)) return "unpublished";

  const fileHash = row.file_hash ? normaliseHash(row.file_hash) : null;
  if (!fileHash) return "file_hash column is not a sha256 hash";

  let doc: unknown;
  try {
    doc = JSON.parse(row.data);
  } catch {
    return "data is not valid JSON";
  }
  const subjectHash = field(doc, "subject", "file_hash");
  if (typeof subjectHash !== "string" || normaliseHash(subjectHash) !== fileHash) {
    return "subject.file_hash in data does not match the file_hash column";
  }

  const created = field(doc, "proof", "created");
  const time = validTime(typeof created === "string" ? created : null) ?? validTime(row.created_at) ?? Infinity;
  return { row, fileHash, time };
}

/** Earliest proof.created (then created_at), ties to the smaller id; as gami-app's primaryCandidate. */
function earliest(valid: readonly ValidRow[]): ValidRow | null {
  let best: ValidRow | null = null;
  for (const v of valid) {
    if (best === null || v.time < best.time || (v.time === best.time && v.row.id < best.row.id)) best = v;
  }
  return best;
}

function field(doc: unknown, a: string, b: string): unknown {
  if (!doc || typeof doc !== "object") return undefined;
  const outer = (doc as Record<string, unknown>)[a];
  if (!outer || typeof outer !== "object") return undefined;
  return (outer as Record<string, unknown>)[b];
}

function validTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}
