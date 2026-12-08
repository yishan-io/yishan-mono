import type { DaemonRestartResult } from "../../shared/contracts/desktopBridge/daemon";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";
import { isDevMode } from "../os/env";
import { delay } from "../os/process";
import { type CliCommandResult, type CliCommandRunner, runCli } from "./cli";
import { DevDaemon } from "./devProcess";
import { type DaemonInfo, fetchInfo, waitUntilHealthy } from "./health";
import { readStopDaemonOnQuit, writeStopDaemonOnQuit } from "./settings";
import { type HomeMarker, type LayoutCheck, type UpgradeHooks, readHomeMarker, upgradeTimeoutMs } from "./upgrade";

/** Health checks before starting: is a daemon already running? */
const precheckRetryCount = 1;
const precheckRetryDelayMs = 20;

/** `go run` compiles first in development, so the dev daemon gets far longer to come up. */
const devStartRetryCount = 200;
type Logger = Pick<Console, "warn">;
type Options = {
  run?: CliCommandRunner;
  logger?: Logger;
  fetch?: typeof fetch;
  devProcess?: DevDaemon;
  preferCli?: boolean;
  upgrade?: UpgradeHooks;
  readMarker?: () => Promise<HomeMarker | null>;
};

function formatFailure(action: string, result: CliCommandResult) {
  const details = [result.stderr, result.stdout].join("\n").trim();
  return details
    ? `Failed to ${action}: ${details}`
    : `Failed to ${action}: CLI command exited with code ${result.exitCode}`;
}

/**
 * The local daemon: starts it (CLI `daemon start`, or a foreground child in development),
 * stops and restarts it, and reads its info from the health endpoint.
 */
export class Daemon {
  private readonly run: CliCommandRunner;
  private readonly logger: Logger;
  private readonly fetchFn: typeof fetch;
  private readonly devProcess: DevDaemon;
  private readonly preferCli: boolean;
  private readonly upgradeHooks: UpgradeHooks;
  private readonly readMarker: () => Promise<HomeMarker | null>;
  private startInFlight: Promise<void> | null = null;
  /** User setting: quitting the desktop app also stops the daemon. Read by loadSettings(). */
  stopOnQuit = false;

  constructor(options: Options = {}) {
    this.run = options.run ?? runCli;
    this.logger = options.logger ?? console;
    this.fetchFn = options.fetch ?? fetch;
    this.devProcess = options.devProcess ?? new DevDaemon();
    this.preferCli = options.preferCli ?? Boolean(options.run);
    this.upgradeHooks = options.upgrade ?? {};
    this.readMarker = options.readMarker ?? readHomeMarker;
  }

  /** Loads the persisted daemon settings; unreadable settings keep the defaults. */
  async loadSettings(): Promise<void> {
    this.stopOnQuit = await readStopDaemonOnQuit();
  }

  /** Persists and applies whether quitting the desktop app also stops the daemon. */
  async setStopOnQuit(value: boolean): Promise<void> {
    await writeStopDaemonOnQuit(value);
    this.stopOnQuit = value;
  }

  private async wait(options?: { retryCount?: number; retryDelayMs?: number }) {
    await waitUntilHealthy(this.fetchFn, delay, options);
  }

  private async stopCliDaemon(): Promise<void> {
    const result = await this.run(["daemon", "stop"]);
    if (result.error) {
      this.logger.warn(`Failed to stop daemon: ${result.error}`);
      return;
    }
    if (result.exitCode !== 0 && result.exitCode !== 6) this.logger.warn(formatFailure("stop daemon", result));
  }

  async ensureStarted(): Promise<void> {
    if (this.startInFlight) return await this.startInFlight;
    const task = this.start();
    this.startInFlight = task;
    try {
      await task;
    } finally {
      if (this.startInFlight === task) this.startInFlight = null;
    }
  }

  /**
   * Upgrades a Yishan home with an older layout before anything else: the upgrade stops a daemon of an older
   * version, which would otherwise answer the health check and keep running on the old data. A marker is not
   * enough to skip it: the CLI tells whether the marker's layout is older than the one it reads.
   */
  private async upgradeIfNeeded(): Promise<void> {
    if ((await this.readMarker()) && !(await this.cliNeedsUpgrade())) return;
    this.upgradeHooks.onStart?.();
    let marker: HomeMarker | null = null;
    try {
      const result = await this.run(["upgrade"], { timeoutMs: upgradeTimeoutMs });
      if (result.error) throw new Error(`Failed to upgrade the Yishan home: ${result.error}`);
      if (result.exitCode !== 0) throw new Error(formatFailure("upgrade the Yishan home", result));
      marker = await this.readMarker();
    } finally {
      this.upgradeHooks.onFinish?.(marker);
    }
  }

  /** Asks the CLI whether the home's layout is older than the one it reads; a CLI that cannot tell needs none. */
  private async cliNeedsUpgrade(): Promise<boolean> {
    const result = await this.run(["upgrade", "--check", "--output", "json"]);
    if (result.error || result.exitCode !== 0) {
      this.logger.warn(formatFailure("check the Yishan home layout", result));
      return false;
    }
    try {
      return (JSON.parse(result.stdout) as LayoutCheck).needsUpgrade === true;
    } catch {
      return false;
    }
  }

  private async start(): Promise<void> {
    await this.upgradeIfNeeded();
    if (isDevMode() && !this.preferCli) {
      await this.devProcess.start(
        () => this.wait({ retryCount: devStartRetryCount }),
        () => this.stopCliDaemon(),
      );
      return;
    }
    try {
      await this.wait({
        retryCount: precheckRetryCount,
        retryDelayMs: precheckRetryDelayMs,
      });
      return;
    } catch {}
    const result = await this.run(["daemon", "start"]);
    if (result.error) throw new Error(`Failed to start daemon: ${result.error}`);
    if (result.exitCode !== 0) throw new Error(formatFailure("start daemon", result));
    try {
      await this.wait();
    } catch (error: unknown) {
      throw new Error(`Daemon did not become healthy after start: ${getErrorMessage(error)}`);
    }
  }

  /** Stops then starts the daemon; a failed stop is logged so the start still runs. */
  async restart(): Promise<DaemonRestartResult> {
    try {
      try {
        await this.stop();
      } catch (error: unknown) {
        this.logger.warn(`Daemon stop during restart failed: ${getErrorMessage(error)}`);
      }
      await this.ensureStarted();
      return { success: true, daemonInfo: await this.getInfo() };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  }

  async stop(): Promise<void> {
    if (isDevMode() && (await this.devProcess.stop())) return;
    await this.stopCliDaemon();
  }

  async getInfo(): Promise<DaemonInfo> {
    try {
      return await fetchInfo(this.fetchFn);
    } catch {
      await this.ensureStarted();
    }
    try {
      return await fetchInfo(this.fetchFn);
    } catch (error: unknown) {
      const message = getErrorMessage(error);
      this.logger.warn(`Failed to load daemon info after recovery: ${message}`);
      throw new Error(`Failed to load daemon info: ${message}`);
    }
  }
}
