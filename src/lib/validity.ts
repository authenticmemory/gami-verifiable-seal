// Whether a seal may stand for these rows, and which websites may show it (specs/02-lookup-api R7–R11).
//
// Validity here is a DATABASE fact: a published status, and the hash inside the stored record agreeing
// with its row. No signature is checked (specs/decisions.md, "Validity trusts the database status"), so
// nothing in this service calls a record "verified".
//
// The rows all come from one lookup by file hash, so they describe the same file; several rows mean
// several imports or several institutions anchoring it, and each valid one adds its websites.
import { normaliseHash } from "./hash.js";
import { PUBLISHED_STATUSES, type RecordRow } from "./records.js";

export interface SealAnswer {
  /** The record's normalised file hash, for the verifier link. */
  hash: string;
  /** Union of embed_domains over the institutions holding a valid row. Empty = shown nowhere. */
  embedDomains: string[];
}

/** Called for a row the database disagrees with itself about, so an operator can look. */
export type InvalidRowReporter = (id: string, reason: string) => void;

const PUBLISHED = new Set<string>(PUBLISHED_STATUSES);

export function decide(rows: readonly RecordRow[], reportInvalid: InvalidRowReporter = () => {}): SealAnswer | null {
  let hash: string | null = null;
  const domains = new Set<string>();

  for (const row of rows) {
    const checked = check(row);
    if (checked === null) continue;
    if ("reason" in checked) {
      reportInvalid(row.id, checked.reason);
      continue;
    }
    hash ??= checked.fileHash;
    for (const d of row.embed_domains ?? []) if (typeof d === "string" && d) domains.add(d);
  }

  return hash === null ? null : { hash, embedDomains: [...domains] };
}

/** A valid row's normalised file hash, why the row is inconsistent, or null when it is unpublished. */
function check(row: RecordRow): { fileHash: string } | { reason: string } | null {
  if (!PUBLISHED.has(row.status)) return null;

  const fileHash = row.file_hash ? normaliseHash(row.file_hash) : null;
  if (!fileHash) return { reason: "file_hash column is not a sha256 hash" };

  let doc: unknown;
  try {
    doc = JSON.parse(row.data);
  } catch {
    return { reason: "data is not valid JSON" };
  }
  const subject = doc && typeof doc === "object" ? (doc as Record<string, unknown>).subject : undefined;
  const subjectHash = subject && typeof subject === "object" ? (subject as Record<string, unknown>).file_hash : undefined;
  if (typeof subjectHash !== "string" || normaliseHash(subjectHash) !== fileHash) {
    return { reason: "subject.file_hash in data does not match the file_hash column" };
  }
  return { fileHash };
}
