// @vitest-environment jsdom

import { editorPreference } from "@renderer/domains/preferences";
import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorSettingsView } from "./EditorSettingsView";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": async ({ value }) => ({ found: true, value }) });
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key.replace("settings.appearance.editor.", "") }),
}));

beforeEach(() => {
  seedPreference(editorPreference);
  render(<EditorSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("EditorSettingsView", () => {
  it.each([
    ["theme.label", "Dracula", { codeTheme: "dracula" }],
    ["fontSize.label", "15", { fontSize: 15 }],
  ])("saves the selected %s", (label, option, expected) => {
    fireEvent.mouseDown(screen.getByLabelText(label));
    fireEvent.click(screen.getByRole("option", { name: option }));

    expect(cachedPreference(editorPreference)).toMatchObject(expected);
  });

  it("saves and shows the word wrap switch", async () => {
    const toggle = () => screen.getByRole<HTMLInputElement>("switch", { name: "wordWrap.label" });
    fireEvent.click(toggle());

    await waitFor(() => expect(toggle().checked).toBe(false));
    expect(cachedPreference(editorPreference)?.wordWrap).toBe(false);
  });
});
