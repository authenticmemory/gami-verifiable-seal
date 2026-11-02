// Runs src/server.ts as a real child process, for checks that are about the process itself:
// startup refusal, the start line, request logs, signals.
import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export interface ServerProcess {
  readonly child: ChildProcess;
  readonly port: number;
  /** Everything written to stdout and stderr so far. */
  output(): string;
  /** Resolves with the exit code (or null when killed by a signal). */
  exited: Promise<number | null>;
  waitFor(text: string, timeoutMs?: number): Promise<void>;
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

export async function startServer(env: Record<string, string>): Promise<ServerProcess> {
  const port = env.PORT ? Number(env.PORT) : await freePort();
  let out = "";
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: ROOT,
    // Only what the test passes, plus PATH: nothing leaks in from the developer's shell or .env.
    env: { PATH: process.env.PATH ?? "", PORT: String(port), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (d) => { out += d; });
  child.stderr!.on("data", (d) => { out += d; });
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));

  return {
    child,
    port,
    output: () => out,
    exited,
    waitFor: (text, timeoutMs = 10_000) =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const tick = () => {
          if (out.includes(text)) return resolve();
          if (child.exitCode !== null) return reject(new Error(`server exited before "${text}":\n${out}`));
          if (Date.now() - started > timeoutMs) return reject(new Error(`timed out waiting for "${text}":\n${out}`));
          setTimeout(tick, 25);
        };
        tick();
      }),
  };
}
