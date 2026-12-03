import { popupStore } from "@renderer/app/state/popupStore";
import { hotkeyPreference, updatePreference, usePreference } from "@renderer/domains/preferences";
import { subscribeHostEvent } from "@renderer/transport/host/events";
import { HotkeysProvider, type HotkeysProviderOptions, useHotkey } from "@tanstack/react-hotkeys";
import { type ReactNode, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { getHotkeyPlatform } from "../../../../shortcuts/hotkeys";

const SETTINGS_ROUTE = "/settings";
const WORKSPACE_ROUTE = "/";

/**
 * Hotkeys listen in the capture phase, so a shortcut runs before the focused element sees its key,
 * as a terminal would otherwise take Ctrl+T on Linux for itself.
 */
const DEFAULT_OPTIONS: HotkeysProviderOptions = { platform: getHotkeyPlatform(), hotkey: { capture: true } };

const NO_CUSTOM_HOTKEYS = {};

/** Registers the shortcuts that work on every page, and lets keys pressed in a webview reach them. */
function GlobalShortcuts() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useHotkey(appHotkeys["open-keybindings"], () => navigate(`${SETTINGS_ROUTE}?tab=keybindings`), {
    enabled: pathname !== SETTINGS_ROUTE,
  });

  // A webview guest swallows its key presses; the main process forwards them, and dispatching them
  // on the document runs the shortcuts registered there. Shortcuts bound to an element never see
  // them, as focus inside a webview is never inside that element.
  useEffect(
    () =>
      subscribeHostEvent("webview.keydown", (payload) => {
        document.dispatchEvent(new KeyboardEvent("keydown", payload));
      }),
    [],
  );

  return null;
}

/**
 * Provides the app hotkeys with the user's custom hotkeys, saving every change the settings page
 * makes. Each shortcut is registered by the component that owns its action.
 */
export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const settings = usePreference(hotkeyPreference);
  return (
    <HotkeysProvider
      appHotkeys={appHotkeys}
      customHotkeys={settings?.custom ?? NO_CUSTOM_HOTKEYS}
      onCustomHotkeysChange={(custom) => {
        // A change made before the saved hotkeys are known would replace them.
        if (settings) void updatePreference(hotkeyPreference, { custom });
      }}
      defaultOptions={DEFAULT_OPTIONS}
    >
      <GlobalShortcuts />
      {children}
    </HotkeysProvider>
  );
}

/**
 * The scope of workspace shortcuts: they work only on the workspace page (not under the settings
 * overlay) and while no popup is open.
 */
export function WorkspaceShortcutScope({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isPopupOpen = popupStore((state) => state.popupCount > 0);
  return (
    <HotkeysProvider scope="workspace" enabled={pathname === WORKSPACE_ROUTE && !isPopupOpen}>
      {children}
    </HotkeysProvider>
  );
}
