// @vitest-environment jsdom

import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markdownPreference } from "../../queries/markdownPreference";
import { MarkdownSettingsView } from "./MarkdownSettingsView";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": async ({ value }) => ({ found: true, value }) });
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key.replace("settings.appearance.markdown.", "") }),
}));

beforeEach(() => {
  seedPreference(markdownPreference);
  render(<MarkdownSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("MarkdownSettingsView", () => {
  it.each([
    ["theme", "dark", { theme: "dark" }],
    ["previewFontSize", "large", { fontSize: "large" }],
    ["previewWidth", "full", { width: "full" }],
  ])("saves the selected %s", (name, option, expected) => {
    fireEvent.mouseDown(screen.getByLabelText(`${name}.label`));
    fireEvent.click(screen.getByRole("option", { name: `${name}.options.${option}` }));

    expect(cachedPreference(markdownPreference)).toMatchObject(expected);
  });

  it("saves and shows the outline switch", async () => {
    const toggle = () => screen.getByRole<HTMLInputElement>("switch", { name: "outlineVisible.label" });
    fireEvent.click(toggle());

    await waitFor(() => expect(toggle().checked).toBe(true));
    expect(cachedPreference(markdownPreference)?.isOutlineVisible).toBe(true);
  });
});
