// The seal's lookup key from the query string (specs/02-lookup-api R1–R4). The seal is looked up by
// the file hash only; every other parameter is ignored.
import { normaliseHash } from "./hash.js";

/** The normalised "sha256:<hex>" from ?hash=, or null when missing or malformed (the route answers 400). */
export function parseBadgeQuery(params: URLSearchParams): string | null {
  // URLSearchParams.get returns the first value of a repeated parameter.
  const raw = (params.get("hash") ?? "").trim();
  return raw ? normaliseHash(raw) : null;
}
