import { readFile } from "node:fs/promises";
import type { DaemonLogResult } from "../../shared/contracts/desktopBridge/daemon";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";
import { daemonLogPath } from "./endpoint";

function isFileNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/** Reads the daemon log; a missing log reads as empty. */
export async function readDaemonLog(): Promise<DaemonLogResult> {
  try {
    return { ok: true, content: await readFile(daemonLogPath(), "utf8") };
  } catch (error: unknown) {
    if (isFileNotFoundError(error)) return { ok: true, content: "" };
    return { ok: false, error: getErrorMessage(error) };
  }
}
