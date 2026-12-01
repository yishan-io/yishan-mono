import { type ChildProcess, spawn } from "node:child_process";
import { buildProfileArgs, resolveCliInvocation } from "../cli/cliInvocation";
import { terminateChildProcess } from "../runtime/process";

const relayUrl = "http://127.0.0.1:8788";
/** The dev daemon signs in against, and calls, the local api-service. */
const devApiBaseUrl = () => process.env.VITE_API_BASE_URL?.trim() || "http://localhost:8787";
const stopTimeoutMs = 5_000;

/** Owns the foreground daemon child used only in desktop development mode. */
export class DaemonDevProcess {
  private child: ChildProcess | null = null;

  /** Starts a healthy foreground daemon, recycling an unhealthy owned child. */
  async start(waitForHealthy: () => Promise<void>, stopProfileDaemon: () => Promise<void>): Promise<void> {
    if (this.child && !this.child.killed && this.child.exitCode === null && this.child.signalCode === null) {
      try {
        await waitForHealthy();
        return;
      } catch {
        await this.stop();
      }
    }

    await stopProfileDaemon();
    const invocation = resolveCliInvocation();
    const child = spawn(
      invocation.executablePath,
      [
        ...invocation.prefixArgs,
        "daemon",
        "run",
        "--relay-url",
        relayUrl,
        "--api-base-url",
        devApiBaseUrl(),
        ...buildProfileArgs(),
      ],
      { stdio: "ignore", env: process.env, cwd: invocation.cwd },
    );
    this.child = child;
    child.once("exit", () => {
      if (this.child === child) this.child = null;
    });
    const exitBeforeHealthy = new Promise<never>((_, reject) => {
      child.once("error", reject);
      child.once("exit", (exitCode, signal) => {
        const status = typeof exitCode === "number" ? `code ${exitCode}` : `signal ${signal ?? "unknown"}`;
        reject(new Error(`dev daemon exited before becoming healthy (${status})`));
      });
    });
    await Promise.race([waitForHealthy(), exitBeforeHealthy]);
  }

  /** Stops the foreground daemon child, waiting before a replacement can start. */
  async stop(): Promise<boolean> {
    const child = this.child;
    this.child = null;
    if (!child) return false;
    if (child.killed || child.exitCode !== null || child.signalCode !== null) return true;

    await terminateChildProcess(child, stopTimeoutMs);
    return true;
  }
}
