import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { resolveDaemonProfilePath } from "./endpoint";

type DaemonSettings = { quitOnExit: boolean };

function settingsFilePath(): string {
  return resolveDaemonProfilePath("daemon.settings.json");
}

async function readDaemonSettings(): Promise<DaemonSettings> {
  try {
    const parsed = JSON.parse(await readFile(settingsFilePath(), "utf8")) as Partial<DaemonSettings>;
    return { quitOnExit: parsed.quitOnExit === true };
  } catch {
    return { quitOnExit: false };
  }
}

/** Whether quitting the desktop app also stops the daemon; false when unset or unreadable. */
export async function readStopDaemonOnQuit(): Promise<boolean> {
  return (await readDaemonSettings()).quitOnExit;
}

/** Persists whether quitting the desktop app also stops the daemon. */
export async function writeStopDaemonOnQuit(value: boolean): Promise<void> {
  const settings = await readDaemonSettings();
  settings.quitOnExit = value;
  const filePath = settingsFilePath();
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(settings, null, 2), "utf8");
}
