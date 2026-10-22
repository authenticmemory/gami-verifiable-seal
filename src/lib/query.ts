// The seal's lookup keys from the query string (specs/02-lookup-api R1–R4), ported from gami-app's
// badge.ts parseBadgeQuery. archival_id was removed by product decision and is not read.
import { normaliseHash } from "./hash.js";

export interface EmbedKeys {
  /** Normalised "sha256:<hex>". */
  hash?: string;
  fileId?: string;
}

export const MAX_FILE_ID = 100;

/** At least one of hash / file_id, both well-formed; null for anything else (the route answers 400). */
export function parseBadgeQuery(params: URLSearchParams): EmbedKeys | null {
  // URLSearchParams.get returns the first value of a repeated parameter.
  const rawHash = (params.get("hash") ?? "").trim();
  const fileId = (params.get("file_id") ?? "").trim();

  if (fileId.length > MAX_FILE_ID) return null;

  const hash = rawHash ? normaliseHash(rawHash) : null;
  if (rawHash && !hash) return null;
  if (!hash && !fileId) return null;

  return {
    ...(hash ? { hash } : {}),
    ...(fileId ? { fileId } : {}),
  };
}
