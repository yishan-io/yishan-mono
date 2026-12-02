import { type HotkeyPlatform, matchesAnyHotkey } from "./hotkeys";
import type { ShortContext, ShortcutDefinition } from "./types";

/**
 * Returns true when the current context satisfies the scope precondition for one shortcut.
 * Scope preconditions are checked before shouldRun so individual shortcuts don't
 * need to repeat the same baseline route/popup guards.
 *
 * - "global"    — no precondition; fires on any route
 * - "workspace" — requires isWorkspaceRoute and no popup open
 */
function matchesScope(definition: ShortcutDefinition, context: ShortContext): boolean {
  if (definition.scope === "workspace") {
    return context.isWorkspaceRoute && !context.isPopupOpen;
  }

  return true;
}

/**
 * Runs the first shortcut whose hotkeys the event presses and that handles it, then stops the
 * event. A shortcut that declines (its run returns false) leaves the event to the next one and,
 * failing all, to the focused element, such as a terminal that uses the key itself.
 */
export function processShortcuts(
  definitions: readonly ShortcutDefinition[],
  context: ShortContext,
  event: KeyboardEvent,
  platform: HotkeyPlatform,
): void {
  for (const definition of definitions) {
    if (!matchesAnyHotkey(event, definition.keys, platform) || !matchesScope(definition, context)) {
      continue;
    }

    if (definition.run(context, event)) {
      event.stopPropagation();
      return;
    }
  }
}
