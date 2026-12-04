import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { isDevMode } from "../os/env";

const stateFileName = "daemon.state.json";
const idFileName = "daemon.id";
const systemLogFileName = "system.log";
const runtimeLogFileName = "runtime.log";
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

/** Resolves a file in the Yishan home. */
export function homePath(...segments: string[]): string {
  return resolve(yishanHome(), ...segments);
}

/** The environment for CLI processes: development mode passes its home, release builds inherit YISHAN_HOME. */
export function cliEnv(): NodeJS.ProcessEnv {
  return isDevMode() ? { ...process.env, YISHAN_HOME: yishanHome() } : process.env;
}

export function stateFilePath(): string {
  return homePath(stateFileName);
}

export function idFilePath(): string {
  return homePath(idFileName);
}

export function systemLogPath(): string {
  return homePath("logs", systemLogFileName);
}

/** Resolves an account-scoped daemon log path when the user id is a safe path segment. */
export function accountLogPath(userId: string): string | null {
  if (!isSafeAccountUserId(userId)) return null;
  return homePath("accounts", userId, "logs", runtimeLogFileName);
}

/** Reads the active account id from the credential file without exposing credential contents. */
export async function readActiveUserId(): Promise<string | null> {
  try {
    return parseCredentialUserId(await readFile(homePath("credential.yaml"), "utf8"));
  } catch {
    return null;
  }
}

function parseCredentialUserId(credential: string): string | null {
  for (const credentialLine of credential.split(/\r?\n/)) {
    const match = credentialLine.match(/^\s*user_id\s*:\s*(.*?)\s*(?:#.*)?$/);
    if (!match) continue;
    const rawUserId = match[1];
    if (rawUserId === undefined) return null;
    const value = rawUserId.trim();
    const userId =
      (value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))
        ? value.slice(1, -1).trim()
        : value;
    return isSafeAccountUserId(userId) ? userId : null;
  }
  return null;
}

function isSafeAccountUserId(userId: string): boolean {
  return (
    Boolean(userId) &&
    userId !== "." &&
    userId !== ".." &&
    !userId.includes("/") &&
    !userId.includes("\\") &&
    !userId.includes("\0") &&
    !userId.includes("\r") &&
    !userId.includes("\n")
  );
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
