// Integration-test database settings, with the guard from specs/testing.md rule 2: these suites write
// fixtures, so they refuse to run against anything but the disposable compose Postgres.
//
//   TEST_DATABASE_URL  writable owner connection, used ONLY by tests to create/delete fixtures
//   SEAL_DATABASE_URL  the read-only role, the connection the service itself uses
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "postgres"]);

export const TEST_DATABASE_URL = local(
  "TEST_DATABASE_URL",
  process.env.TEST_DATABASE_URL ?? "postgres://seal_owner:seal-local-owner@127.0.0.1:55432/gami",
);
export const SEAL_DATABASE_URL = local(
  "SEAL_DATABASE_URL",
  process.env.SEAL_DATABASE_URL ?? "postgres://gami_seal_ro:seal-local-ro@127.0.0.1:55432/gami",
);

function local(name: string, value: string): string {
  const host = new URL(value).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`${name} points at "${host}". Integration tests only run against the local compose Postgres.`);
  }
  return value;
}

/** Verifier base used by every test that builds the app or starts the server. */
export const TEST_VERIFIER = "https://verify.test.example";

/** Same URL with a different host and port (to route through a test proxy). */
export function withHostPort(value: string, host: string, port: number): string {
  const url = new URL(value);
  url.hostname = host;
  url.port = String(port);
  return url.toString();
}
