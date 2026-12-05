import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, resolve } from "node:path";
import { defaultContextLinkName } from "../../shared/contracts/desktopBridge/contextLink";
import { isDevMode } from "../os/env";

const stateFileName = "daemon.state.json";
const idFileName = "daemon.id";
const daemonLogFileName = "daemon.log";
type DaemonState = { host: string; port: number };

/**
 * Resolves the Yishan home, which holds every file of the CLI and daemon. Development mode always uses
 * ~/.yishan-dev and ignores an inherited YISHAN_HOME; otherwise YISHAN_HOME (absolute) replaces ~/.yishan.
 */
export function yishanHome(): string {
  if (isDevMode()) return resolve(homedir(), ".yishan-dev");
  const custom = process.env.YISHAN_HOME?.trim();
  return custom && isAbsolute(custom) ? resolve(custom) : resolve(homedir(), ".yishan");
}

/**
 * The per-project context link in each worktree, as the CLI names it: a home named ~/.yishan-<name> links
 * .<name>-context, so the development home's ~/.yishan-dev links .dev-context; any other home links .my-context.
 */
export function contextLinkName(): string {
  const name = basename(yishanHome()).match(/^\.yishan-([^./\\]+)$/)?.[1];
  return name ? `.${name}-context` : defaultContextLinkName;
}

/** Resolves a file in the Yishan home. */
export function homePath(...segments: string[]): string {
  return resolve(yishanHome(), ...segments);
}

/** The environment for CLI processes: development mode passes its home, release builds inherit YISHAN_HOME. */
export function cliEnv(): NodeJS.ProcessEnv {
  return isDevMode() ? { ...process.env, YISHAN_HOME: yishanHome() } : process.env;
}

/** The running daemon's state file, in the run directory of the Yishan home. */
export function stateFilePath(): string {
  return homePath("run", stateFileName);
}

export function idFilePath(): string {
  return homePath(idFileName);
}

/** The daemon log, in the log directory of the Yishan home. */
export function daemonLogPath(): string {
  return homePath("logs", daemonLogFileName);
}

/** Resolves a file in the local data directory of the Yishan home. */
export function dataPath(...segments: string[]): string {
  return homePath("data", ...segments);
}

/** Reads the persisted daemon id, returning an empty value if unavailable. */
export async function readDaemonId(): Promise<string> {
  try {
    return (await readFile(idFilePath(), "utf8")).trim();
  } catch {
    return "";
  }
}

async function readState(): Promise<DaemonState> {
  const path = stateFilePath();
  const raw = await readFile(path, "utf8");
  const parsed = JSON.parse(raw) as { host?: unknown; port?: unknown };
  const host = typeof parsed.host === "string" ? parsed.host.trim() : "";
  const port = typeof parsed.port === "number" ? parsed.port : 0;
  if (!host || port <= 0) throw new Error("daemon state is invalid");
  return { host, port };
}

/** Derives the WebSocket URL from a health URL, or returns empty for malformed input. */
export function webSocketUrlFromHealthUrl(healthUrl: string): string {
  try {
    const url = new URL(healthUrl);
    return `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}/ws`;
  } catch {
    return "";
  }
}

/** Resolves health URL from persisted state in development, otherwise explicit overrides then persisted state. */
export async function healthUrl(): Promise<string> {
  if (!isDevMode()) {
    const health = process.env.YISHAN_DAEMON_HEALTH_URL?.trim();
    if (health) return health;
    const ws = process.env.YISHAN_DAEMON_WS_URL?.trim();
    if (ws)
      try {
        const url = new URL(ws);
        return `${url.protocol === "wss:" ? "https:" : "http:"}//${url.host}/healthz`;
      } catch {}
  }
  const state = await readState();
  return `http://${state.host}:${state.port}/healthz`;
}

/** Resolves WebSocket URL from persisted state in development, otherwise explicit overrides then persisted state. */
export async function webSocketUrl(): Promise<string> {
  if (!isDevMode()) {
    const ws = process.env.YISHAN_DAEMON_WS_URL?.trim();
    if (ws) return ws;
    const health = process.env.YISHAN_DAEMON_HEALTH_URL?.trim();
    if (health) {
      const inferred = webSocketUrlFromHealthUrl(health);
      if (inferred) return inferred;
    }
  }
  const state = await readState();
  return `ws://${state.host}:${state.port}/ws`;
}
