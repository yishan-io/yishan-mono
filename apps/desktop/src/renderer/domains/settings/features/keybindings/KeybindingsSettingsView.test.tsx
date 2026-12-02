// @vitest-environment jsdom

import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { KeybindingsSettingsView } from "./KeybindingsSettingsView";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) => (values ? `${key} ${Object.values(values).join()}` : key),
  }),
}));

const closeSettings = vi.fn();

function CloseProbe() {
  useHotkey(appHotkeys["close-keybindings"], closeSettings, { ignoreInputs: true });
  return null;
}

function renderSettings() {
  const onCustomHotkeysChange = vi.fn();
  render(
    <HotkeysProvider
      appHotkeys={appHotkeys}
      onCustomHotkeysChange={onCustomHotkeysChange}
      defaultOptions={{ platform: "mac", hotkey: { capture: true } }}
    >
      <CloseProbe />
      <KeybindingsSettingsView />
    </HotkeysProvider>,
  );
  return onCustomHotkeysChange;
}

function row(descriptionKey: string): HTMLElement {
  const label = screen.getByText(descriptionKey);
  const element = label.parentElement?.parentElement;
  if (!element) {
    throw new Error(`no row for ${descriptionKey}`);
  }

  return element;
}

function pressCmd(key: string) {
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key, code: `Key${key.toUpperCase()}`, metaKey: true, bubbles: true }),
    );
  });
}

describe("KeybindingsSettingsView", () => {
  afterEach(cleanup);

  it("lists every shortcut with its hotkey, and the fixed tab-index keys", () => {
    renderSettings();

    expect(within(row("keybindings.actions.toggleLeftPane")).getByText("B")).toBeTruthy();
    expect(within(row("keybindings.actions.selectTabByIndex")).getByText("1-9")).toBeTruthy();
    expect(within(row("keybindings.actions.selectTabByIndex")).queryByRole("button")).toBeNull();
  });

  it("records a new hotkey and saves it, then resets it", () => {
    const onCustomHotkeysChange = renderSettings();
    const toggleLeft = row("keybindings.actions.toggleLeftPane");

    fireEvent.click(within(toggleLeft).getByRole("button", { name: "keybindings.remap" }));
    pressCmd("j");

    expect(onCustomHotkeysChange).toHaveBeenLastCalledWith({ "toggle-left-pane": "Mod+J" });
    expect(within(toggleLeft).getByText("J")).toBeTruthy();

    fireEvent.click(within(toggleLeft).getByRole("button", { name: "keybindings.reset" }));

    expect(onCustomHotkeysChange).toHaveBeenLastCalledWith({});
  });

  it("refuses a hotkey another shortcut uses and keeps recording", () => {
    const onCustomHotkeysChange = renderSettings();
    const toggleLeft = row("keybindings.actions.toggleLeftPane");

    fireEvent.click(within(toggleLeft).getByRole("button", { name: "keybindings.remap" }));
    pressCmd("t");

    expect(onCustomHotkeysChange).not.toHaveBeenCalled();
    expect(within(toggleLeft).getByText("keybindings.captureConflict keybindings.actions.openTerminal")).toBeTruthy();
    expect(within(toggleLeft).getByText("keybindings.inputHint")).toBeTruthy();
  });

  it("refuses the fixed tab-index keys", () => {
    const onCustomHotkeysChange = renderSettings();
    const toggleLeft = row("keybindings.actions.toggleLeftPane");

    fireEvent.click(within(toggleLeft).getByRole("button", { name: "keybindings.remap" }));
    fireEvent.keyDown(document.body, { key: "1", code: "Digit1", metaKey: true });

    expect(onCustomHotkeysChange).not.toHaveBeenCalled();
    expect(
      within(toggleLeft).getByText("keybindings.captureConflict keybindings.actions.selectTabByIndex"),
    ).toBeTruthy();
  });

  it("cancels recording on Escape without running the Escape shortcut", () => {
    renderSettings();
    const toggleLeft = row("keybindings.actions.toggleLeftPane");
    const pressEscape = () => fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

    fireEvent.click(within(toggleLeft).getByRole("button", { name: "keybindings.remap" }));
    pressEscape();

    expect(closeSettings).not.toHaveBeenCalled();
    expect(within(toggleLeft).queryByText("keybindings.inputHint")).toBeNull();

    fireEvent.keyUp(document.body, { key: "Escape", code: "Escape" });
    pressEscape();
    expect(closeSettings).toHaveBeenCalledOnce();
  });
});
