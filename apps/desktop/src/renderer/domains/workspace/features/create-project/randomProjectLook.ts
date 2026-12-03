import {
  DEFAULT_PROJECT_ICON_ID,
  PROJECT_COLOR_PRESETS,
  PROJECT_ICON_IDS,
} from "@renderer/ui/project/projectIconPresets";

/** Picks a random icon for a project being created. */
export function pickRandomProjectIcon(): string {
  const iconId = PROJECT_ICON_IDS[Math.floor(Math.random() * PROJECT_ICON_IDS.length)];
  return iconId ?? DEFAULT_PROJECT_ICON_ID;
}

/** Picks a random color for a project being created. */
export function pickRandomProjectColor(): string {
  const preset = PROJECT_COLOR_PRESETS[Math.floor(Math.random() * PROJECT_COLOR_PRESETS.length)];
  return preset ?? "#1E66F5";
}
