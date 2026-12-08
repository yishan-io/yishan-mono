import { readFile } from "node:fs/promises";
import { dataPath, homePath } from "./endpoint";

/** The upgrade backs up the data and moves or converts memory files: it can take far longer than a CLI command. */
export const upgradeTimeoutMs = 10 * 60_000;

/** The Yishan home marker the CLI writes to data/home.json: the layout the home has. */
export type HomeMarker = {
  layout: number;
  /** The upgrade's backup directory, relative to the Yishan home. */
  backup?: string;
  /** What the upgrade could not convert; `yishan upgrade --retry` tries again. */
  problems?: string[];
};

/** What `yishan upgrade --check --output json` prints: the home's layout against the one the CLI reads. */
export type LayoutCheck = {
  layout: number;
  currentLayout: number;
  needsUpgrade: boolean;
};

/** Hooks around a home upgrade, for the app to tell the user. */
export type UpgradeHooks = {
  onStart?: () => void;
  /** Called after every upgrade attempt, with the marker when the upgrade succeeded. */
  onFinish?: (marker: HomeMarker | null) => void;
};

/** Reads the home marker; a missing or unreadable marker means the home needs an upgrade. */
export async function readHomeMarker(): Promise<HomeMarker | null> {
  try {
    return JSON.parse(await readFile(dataPath("home.json"), "utf8")) as HomeMarker;
  } catch {
    return null;
  }
}

/** The report of the upgrade that wrote the marker, if it made a backup. */
export function upgradeReportPath(marker: HomeMarker): string | undefined {
  return marker.backup ? homePath(marker.backup, "report.md") : undefined;
}
