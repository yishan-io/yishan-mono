import { readFile } from "node:fs/promises";
import type { DaemonLogResult, DaemonLogSource } from "../../shared/contracts/desktopBridge/daemon";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";
import {
  readActiveAccountUserId,
  resolveAccountDaemonLogFilePath,
  resolveDaemonLogFilePath,
  resolveLegacyDaemonLogFilePath,
} from "./endpoint";

function isFileNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function resolveLogFilePath(source: DaemonLogSource): Promise<string | { ok: false; error: string }> {
  if (source === "system") return resolveDaemonLogFilePath();
  const userId = await readActiveAccountUserId();
  if (!userId) return { ok: false, error: "No active account is available for account logs." };
  const logFilePath = resolveAccountDaemonLogFilePath(userId);
  return logFilePath ?? { ok: false, error: "The active account cannot be used to resolve account logs." };
}

async function readLegacySystemLog(): Promise<DaemonLogResult> {
  try {
    return { ok: true, content: await readFile(resolveLegacyDaemonLogFilePath(), "utf8") };
  } catch (error: unknown) {
    if (isFileNotFoundError(error)) return { ok: true, content: "" };
    return { ok: false, error: getErrorMessage(error) };
  }
}

/** Reads the system or active-account daemon log; a missing system log falls back to the legacy file. */
export async function readDaemonLog(source: DaemonLogSource): Promise<DaemonLogResult> {
  const logFilePath = await resolveLogFilePath(source);
  if (typeof logFilePath !== "string") return logFilePath;
  try {
    return { ok: true, content: await readFile(logFilePath, "utf8") };
  } catch (error: unknown) {
    if (!isFileNotFoundError(error)) return { ok: false, error: getErrorMessage(error) };
    if (source === "account") return { ok: false, error: "No account daemon log is available." };
    return await readLegacySystemLog();
  }
}
