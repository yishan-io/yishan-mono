/** What a model says about its reasoning: whether it reasons, and which levels its provider maps. */
export type ThinkingCapability = {
  reasoning?: boolean;
  /** Per-level provider mapping; a null value marks the level as unsupported. */
  thinkingLevelMap?: Record<string, string | null>;
  /** The provider's value for a level whose name differs from the canonical one (ys models). */
  thinkingLevelLabels?: Record<string, string>;
};

/**
 * Thinking levels in pi's canonical order (pi-ai EXTENDED_THINKING_LEVELS).
 * Order matters: it is the cycling order and the SDK's clamp preference order.
 */
export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

/**
 * Returns the thinking levels the given model supports, mirroring pi-ai's
 * getSupportedThinkingLevels exactly (the SDK clamps the requested level to
 * this list at session creation):
 * - non-reasoning models support only "off";
 * - a level is unsupported when `thinkingLevelMap[level] === null`;
 * - "xhigh"/"max" additionally require an explicit map entry;
 * - every other level is supported unless explicitly null.
 *
 * Missing data (no model, no map, unknown reasoning) is treated as supporting
 * the full list so callers never warn or block on absent capability info.
 * Note: pi-ai treats an absent `reasoning` field as non-reasoning; here an
 * absent field means "unknown" because daemon-sourced models (settings dialog)
 * may lack it — the safe direction is to not under-report support.
 */
export function getSupportedThinkingLevels(model: ThinkingCapability | null | undefined): ThinkingLevel[] {
  if (!model) {
    return [...THINKING_LEVELS];
  }

  if (model.reasoning === false) {
    return ["off"];
  }

  const map = model.thinkingLevelMap;
  if (!map) {
    return [...THINKING_LEVELS];
  }

  return THINKING_LEVELS.filter((level) => {
    const mapped = map[level];
    if (mapped === null) {
      return false;
    }
    if (level === "xhigh" || level === "max") {
      return mapped !== undefined;
    }
    return true;
  });
}

/** Whether the given level is supported by the model (unknown data → true). */
export function isThinkingLevelSupported(level: string, model: ThinkingCapability | null | undefined): boolean {
  return getSupportedThinkingLevels(model).includes(level as ThinkingLevel);
}

/**
 * Mirrors pi-ai clampThinkingLevel: maps an unsupported requested level to the
 * nearest supported one, walking UP first (so medium on a model that supports
 * only off/high/max becomes high). Used to preview what pi will actually run.
 */
export function clampThinkingLevel(level: string, model: ThinkingCapability | null | undefined): ThinkingLevel {
  const supported = getSupportedThinkingLevels(model);
  const requestedIndex = THINKING_LEVELS.indexOf(level as ThinkingLevel);
  if (requestedIndex === -1) {
    return supported[0] ?? "off";
  }

  for (let index = requestedIndex; index < THINKING_LEVELS.length; index += 1) {
    const candidate = THINKING_LEVELS[index];
    if (candidate !== undefined && supported.includes(candidate)) {
      return candidate;
    }
  }

  for (let index = requestedIndex - 1; index >= 0; index -= 1) {
    const candidate = THINKING_LEVELS[index];
    if (candidate !== undefined && supported.includes(candidate)) {
      return candidate;
    }
  }
  return supported[0] ?? "off";
}

/** A model that names the levels it takes (a daemon model's `thinkingLevels`): every other level is unsupported. */
export function thinkingLevelMapFromLevels(levels: readonly string[]): Record<string, string | null> {
  return Object.fromEntries(THINKING_LEVELS.map((level) => [level, levels.includes(level) ? level : null]));
}

/**
 * One entry of a thinking level picker. `label` is the provider's name for the
 * level; `levels` are the canonical levels that send that same value, and
 * `level` is the one a selection stores.
 */
export type ThinkingLevelOption = {
  level: ThinkingLevel;
  label: string;
  levels: ThinkingLevel[];
};

/**
 * The picker entries for a model: its supported levels under the provider's
 * names, with levels that share a provider value merged into one entry. A
 * merged entry stores the level whose canonical name is the provider value
 * (minimal and low both sending "low" store low), else its lowest level.
 */
export function getThinkingLevelOptions(model: ThinkingCapability | null | undefined): ThinkingLevelOption[] {
  const labels = model?.thinkingLevelLabels ?? {};
  const options: ThinkingLevelOption[] = [];
  for (const level of getSupportedThinkingLevels(model)) {
    const label = labels[level] ?? level;
    const option = options.find((candidate) => candidate.label === label);
    if (!option) {
      options.push({ level, label, levels: [level] });
      continue;
    }
    option.levels.push(level);
    if (level === label) {
      option.level = level;
    }
  }
  return options;
}

/** The picker entry that holds level; undefined when the model does not take it. */
export function findThinkingLevelOption(
  options: readonly ThinkingLevelOption[],
  level: string,
): ThinkingLevelOption | undefined {
  return options.find((option) => option.levels.includes(level as ThinkingLevel));
}

/** Compact display string of the provider's level names, e.g. "off, high, max". */
export function formatSupportedThinkingLevels(model: ThinkingCapability | null | undefined): string {
  return getThinkingLevelOptions(model)
    .map((option) => option.label)
    .join(", ");
}
