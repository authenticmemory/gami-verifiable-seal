// The embeddable script as served (specs/03-badge-delivery R7, R12, R13): public/badge.js with the
// verifier base written in once, at startup. Built once and held in memory; never per request.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** The exact quoted token in public/badge.js that the verifier base replaces. */
export const PLACEHOLDER = '"__GAMI_VERIFIER_BASE_URL__"';

/** Budget for the served script (phase 03 R13, raised by phase 04 R7 for the inlined font). */
export const MAX_SCRIPT_BYTES = 24 * 1024;

export interface BadgeScript {
  body: string;
  /** Strong ETag over the served bytes. */
  etag: string;
}

export class BadgeScriptError extends Error {
  override name = "BadgeScriptError";
}

/** Substitutes the verifier base; refuses unless the placeholder occurs exactly once (R7). */
export function buildBadgeScript(source: string, verifierBaseUrl: string): BadgeScript {
  const count = source.split(PLACEHOLDER).length - 1;
  if (count !== 1) {
    throw new BadgeScriptError(`badge.js must contain the verifier placeholder exactly once, found ${count}`);
  }
  // A JSON string literal is a valid JavaScript string literal; "</script>"-style text cannot occur in
  // a validated URL, and the value is config, never request input.
  const body = source.replace(PLACEHOLDER, () => JSON.stringify(verifierBaseUrl));
  const bytes = Buffer.byteLength(body, "utf8");
  if (bytes > MAX_SCRIPT_BYTES) {
    throw new BadgeScriptError(`badge.js is ${bytes} bytes, over the ${MAX_SCRIPT_BYTES}-byte budget`);
  }
  const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 32)}"`;
  return { body, etag };
}

/** public/badge.js, resolved from this module so it works from src/ (tsx) and dist/ (compiled). */
export const BADGE_SCRIPT_PATH = new URL("../../public/badge.js", import.meta.url);

export function loadBadgeScript(verifierBaseUrl: string, path: URL | string = BADGE_SCRIPT_PATH): BadgeScript {
  return buildBadgeScript(readFileSync(path, "utf8"), verifierBaseUrl);
}
