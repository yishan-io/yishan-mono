import { subscribeHostEvent } from "../../events";
import { getHotkeyPlatform } from "../../shortcuts/hotkeys";
import { processShortcuts } from "../../shortcuts/shortcutRunner";
import type { ShortContext, ShortcutDefinition } from "../../shortcuts/types";

function shouldSkipEscapeShortcutProcessing(event: KeyboardEvent): boolean {
  if (event.key !== "Escape" || !(event.target instanceof Element)) {
    return false;
  }

  const editableElement = event.target.closest("input, textarea, select, [contenteditable]");
  if (!editableElement) {
    return false;
  }

  if (editableElement.matches("input, textarea, select")) {
    return true;
  }

  return editableElement.getAttribute("contenteditable") !== "false";
}

export type ShortcutRuntimeInput = {
  /** Returns the latest shortcut definitions, with user overrides applied. */
  getDefinitions: () => readonly ShortcutDefinition[];
  /** Returns the latest shortcut execution context (routes, stores, commands). */
  getContext: () => ShortContext;
  /** When true, shortcut processing is paused (keybinding capture mode). */
  isCaptureActive: () => boolean;
};

/**
 * Application shortcut runtime (Phase 13, desktop5.md).
 *
 * Long-lived resource: owns the window keydown listener and the webview
 * keydown RPC subscription that feed `processShortcuts`. The React hook only
 * supplies the latest definitions and context and mounts this
 * runtime for the lifetime of the app frame.
 */
export function startShortcutRuntime(input: ShortcutRuntimeInput): () => void {
  const platform = getHotkeyPlatform();
  const handleWindowKeydown = (event: KeyboardEvent) => {
    if (input.isCaptureActive() || shouldSkipEscapeShortcutProcessing(event)) {
      return;
    }

    processShortcuts(input.getDefinitions(), input.getContext(), event, platform);
  };

  window.addEventListener("keydown", handleWindowKeydown, true);

  // Keys pressed inside a webview guest reach the app's shortcuts through the main process.
  const unsubscribeWebviewKeydown = subscribeHostEvent("webview.keydown", (payload) => {
    if (input.isCaptureActive()) {
      return;
    }
    const syntheticEvent = new KeyboardEvent("keydown", payload);
    processShortcuts(input.getDefinitions(), input.getContext(), syntheticEvent, platform);
  });

  return () => {
    window.removeEventListener("keydown", handleWindowKeydown, true);
    unsubscribeWebviewKeydown();
  };
}
