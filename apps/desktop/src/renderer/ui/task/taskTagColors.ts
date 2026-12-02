import type { Tag } from "@shared/contracts/generated/daemon";

/** Canonical hex values for the six named presets, keyed by their i18n slug. */
export const TASK_TAG_COLORS = {
  amber: "#F59E0B",
  blue: "#3B82F6",
  green: "#22C55E",
  purple: "#A855F7",
  red: "#EF4444",
  teal: "#14B8A6",
} as const;

export type TaskTagColorName = keyof typeof TASK_TAG_COLORS;

/** Returns the canonical hex for a preset name, or undefined when not a preset. */
export function getPresetHex(name: TaskTagColorName): string {
  return TASK_TAG_COLORS[name];
}

/** Returns true when hex matches one of the six canonical presets. */
export function isPresetHex(hex: string): boolean {
  return Object.values(TASK_TAG_COLORS).includes(hex as (typeof TASK_TAG_COLORS)[TaskTagColorName]);
}

/** Looks up a catalog entry from an exact daemon-provided display alias. */
export function findTaskTag(tag: string, catalog: Tag[]): Tag | undefined {
  return catalog.find((entry) => entry.aliases.includes(tag));
}
