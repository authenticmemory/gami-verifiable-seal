// May the page at this Origin show the seal? (specs/02-lookup-api R12, R13)
//
// Ported unchanged from gami-app's domain-list.ts (embedOriginAllowed + hostMatches, website flavour).
// The Origin header is set by the browser and cannot be forged by page scripts, so a copied tag on a
// site the institution did not list renders nothing. Entries are read as stored: gami-app normalises
// them on save (lowercase hostname, or "*.example.org" for subdomains only).

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function embedOriginAllowed(
  origin: string | null | undefined,
  domains: readonly string[],
  { allowLocalhost = false }: { allowLocalhost?: boolean } = {},
): boolean {
  if (!origin || origin === "null") return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  // The local-testing exception only ADDS permission; a listed localhost still matches below.
  if (allowLocalhost && LOCAL_HOSTS.has(url.hostname)) return true;
  return websiteMatches(url.hostname, domains);
}

/** Exact host or "*." subdomain wildcard (not the apex); "www.x" and "x" are the same website. */
function websiteMatches(hostname: string, entries: readonly string[]): boolean {
  const host = hostname.toLowerCase();
  const bare = (h: string) => (h.startsWith("www.") ? h.slice(4) : h);
  return entries.some((raw) => {
    const entry = raw.toLowerCase();
    if (entry.startsWith("*.")) {
      const suffix = entry.slice(1); // ".museum.org"
      return host.endsWith(suffix) && host.length > suffix.length;
    }
    return host === entry || bare(host) === bare(entry);
  });
}
