import { readFile } from "node:fs/promises";
import type { DaemonLogResult, DaemonLogSource } from "../../shared/contracts/desktopBridge/daemon";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";
import { accountLogPath, readActiveUserId, systemLogPath } from "./endpoint";

function isFileNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function resolveLogFilePath(source: DaemonLogSource): Promise<string | { ok: false; error: string }> {
  if (source === "system") return systemLogPath();
  const userId = await readActiveUserId();
  if (!userId) return { ok: false, error: "No active account is available for account logs." };
  const logFilePath = accountLogPath(userId);
  return logFilePath ?? { ok: false, error: "The active account cannot be used to resolve account logs." };
}

/** Reads the system or active-account daemon log; a missing system log reads as empty. */
export async function readDaemonLog(source: DaemonLogSource): Promise<DaemonLogResult> {
  const logFilePath = await resolveLogFilePath(source);
  if (typeof logFilePath !== "string") return logFilePath;
  try {
    return { ok: true, content: await readFile(logFilePath, "utf8") };
  } catch (error: unknown) {
    if (!isFileNotFoundError(error)) return { ok: false, error: getErrorMessage(error) };
    if (source === "account") return { ok: false, error: "No account daemon log is available." };
    return { ok: true, content: "" };
  }
}
