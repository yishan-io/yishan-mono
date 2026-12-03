// @vitest-environment jsdom

import { popupStore } from "@renderer/app/state/popupStore";
import { hotkeyPreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { useHotkey } from "@tanstack/react-hotkeys";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { ShortcutsProvider, WorkspaceShortcutScope } from "./ShortcutsProvider";

const mocks = vi.hoisted(() => ({
  webviewKeydown: undefined as ((payload: KeyboardEventInit) => void) | undefined,
}));

vi.mock("@renderer/transport/host/events", () => ({
  subscribeHostEvent: (_event: string, handler: (payload: KeyboardEventInit) => void) => {
    mocks.webviewKeydown = handler;
    return () => {
      mocks.webviewKeydown = undefined;
    };
  },
}));

const toggleLeftPane = vi.fn();

function WorkspaceProbe() {
  useHotkey(appHotkeys["toggle-left-pane"], toggleLeftPane);
  return null;
}

function RouteProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/settings")}>
      {`${location.pathname}${location.search}`}
    </button>
  );
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <ShortcutsProvider>
        <WorkspaceShortcutScope>
          <WorkspaceProbe />
        </WorkspaceShortcutScope>
        <RouteProbe />
      </ShortcutsProvider>
    </MemoryRouter>,
  );
}

function press(key: string, init: KeyboardEventInit = {}) {
  fireEvent.keyDown(document.body, { key, code: `Key${key.toUpperCase()}`, metaKey: true, ...init });
}

describe("ShortcutsProvider", () => {
  beforeEach(() => {
    toggleLeftPane.mockClear();
    seedPreference(hotkeyPreference);
    popupStore.setState({ popupCount: 0 });
  });

  afterEach(cleanup);

  it("runs workspace shortcuts on the workspace page", () => {
    renderApp();

    press("b");

    expect(toggleLeftPane).toHaveBeenCalledOnce();
  });

  it("pauses workspace shortcuts under the settings overlay and while a popup is open", () => {
    renderApp();

    act(() => popupStore.getState().registerPopup());
    press("b");
    act(() => popupStore.getState().unregisterPopup());
    fireEvent.click(screen.getByRole("button"));
    press("b");

    expect(toggleLeftPane).not.toHaveBeenCalled();
  });

  it("opens the keyboard shortcut settings from any page", () => {
    renderApp();

    press("/", { code: "Slash" });

    expect(screen.getByRole("button").textContent).toBe("/settings?tab=keybindings");
  });

  it("runs shortcuts for keys forwarded from a webview", () => {
    renderApp();

    act(() => mocks.webviewKeydown?.({ key: "b", code: "KeyB", metaKey: true }));

    expect(toggleLeftPane).toHaveBeenCalledOnce();
  });

  it("uses the saved custom hotkey in place of the default", () => {
    seedPreference(hotkeyPreference, { custom: { "toggle-left-pane": "Mod+J" } });
    renderApp();

    press("b");
    press("j");

    expect(toggleLeftPane).toHaveBeenCalledOnce();
  });
});
