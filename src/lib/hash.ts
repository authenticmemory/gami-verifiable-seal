// File-hash normalisation, ported from gami-app's registry.ts normaliseHash (specs/02-lookup-api R2).

const HEX64 = /^[0-9a-f]{64}$/;

/** Accepts a bare 64-hex digest or "sha256:<hex>", any case, surrounding spaces; returns "sha256:<hex>" or null. */
export function normaliseHash(input: string): string | null {
  const raw = input.trim().toLowerCase();
  const hex = raw.startsWith("sha256:") ? raw.slice(7) : raw;
  return HEX64.test(hex) ? `sha256:${hex}` : null;
}
