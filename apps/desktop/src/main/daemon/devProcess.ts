import { type ChildProcess, spawn } from "node:child_process";
import { signalProcessGroup, terminateChildProcess, terminateProcessGroup } from "../os/process";
import { resolveCli } from "./cli";
import { cliEnv } from "./endpoint";

/**
 * The dev daemon's relay: the local Worker (`wrangler dev --port 8788`) unless
 * `YISHAN_DEV_RELAY_URL` names another one, e.g. `https://relay.yishan.io` to
 * reach this daemon from the phone. Another relay needs that relay's token in
 * `YISHAN_DAEMON_RELAY_TOKEN` (`yishan auth token`), which the daemon reads itself.
 */
const devRelayUrl = () => process.env.YISHAN_DEV_RELAY_URL?.trim() || "http://127.0.0.1:8788";

/** The dev daemon signs in against, and calls, the local api-service. */
const devApiBaseUrl = () => process.env.VITE_API_BASE_URL?.trim() || "http://localhost:8787";
const stopTimeoutMs = 5_000;

/**
 * On POSIX the daemon runs in its own session and process group: it has no controlling terminal,
 * so nothing it starts can take over the dev terminal, and stopping the group also stops the
 * compiled daemon binary that `go run` starts as its child.
 */
const usesProcessGroup = () => process.platform !== "win32";

/** Owns the foreground daemon child used only in desktop development mode. */
export class DevDaemon {
  private child: ChildProcess | null = null;
  private releaseExitHook: (() => void) | null = null;

  /** Starts a healthy foreground daemon, recycling an unhealthy owned child. */
  async start(waitForHealthy: () => Promise<void>, stopCliDaemon: () => Promise<void>): Promise<void> {
    if (this.child && !this.child.killed && this.child.exitCode === null && this.child.signalCode === null) {
      try {
        await waitForHealthy();
        return;
      } catch {
        await this.stop();
      }
    }

    await stopCliDaemon();
    const invocation = resolveCli();
    const child = spawn(
      invocation.executablePath,
      [...invocation.prefixArgs, "daemon", "run", "--relay-url", devRelayUrl(), "--api-base-url", devApiBaseUrl()],
      { stdio: "ignore", env: cliEnv(), cwd: invocation.cwd, detached: usesProcessGroup() },
    );
    this.child = child;
    this.holdExitHook(child);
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
    const pid = child.pid;
    if (usesProcessGroup() && pid !== undefined) {
      // The `go run` parent may already be gone while the daemon binary in its group still runs.
      await terminateProcessGroup(pid, stopTimeoutMs);
      this.releaseExitHook?.();
      return true;
    }
    if (child.killed || child.exitCode !== null || child.signalCode !== null) return true;

    await terminateChildProcess(child, stopTimeoutMs);
    return true;
  }

  /** A detached daemon outlives an app that exits without stopping it, so a last-resort hook signals it. */
  private holdExitHook(child: ChildProcess): void {
    this.releaseExitHook?.();
    const pid = child.pid;
    if (!usesProcessGroup() || pid === undefined) return;
    const onExit = () => signalProcessGroup(pid, "SIGTERM");
    process.once("exit", onExit);
    this.releaseExitHook = () => {
      process.removeListener("exit", onExit);
      this.releaseExitHook = null;
    };
  }
}
