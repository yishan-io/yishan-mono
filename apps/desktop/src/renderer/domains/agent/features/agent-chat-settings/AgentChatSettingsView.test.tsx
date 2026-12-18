// @vitest-environment jsdom

import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatPreference } from "../../queries/chatPreference";
import { claudePreference } from "../../queries/claudePreference";
import { AgentChatSettingsView } from "./AgentChatSettingsView";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": async ({ value }) => ({ found: true, value }) });
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string) => key.replace("settings.appearance.agentChat.", "").replace("settings.agents.", ""),
  }),
}));

beforeEach(() => {
  seedPreference(chatPreference);
  seedPreference(claudePreference);
  render(<AgentChatSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("AgentChatSettingsView", () => {
  it("saves and shows the selected width", async () => {
    fireEvent.mouseDown(screen.getByLabelText("width.label"));
    fireEvent.click(screen.getByRole("option", { name: "width.options.full" }));

    expect(cachedPreference(chatPreference)?.width).toBe("full");
    await waitFor(() => expect(screen.getByLabelText("width.label").textContent).toBe("width.options.full"));
  });

  it("keeps prompt suggestions off until turned on, and saves the switch", async () => {
    const toggle = screen.getByRole<HTMLInputElement>("switch", { name: "promptSuggestions.label" });
    expect(toggle.checked).toBe(false);

    fireEvent.click(toggle);

    expect(cachedPreference(chatPreference)?.promptSuggestions).toBe(true);
    await waitFor(() =>
      expect(screen.getByRole<HTMLInputElement>("switch", { name: "promptSuggestions.label" }).checked).toBe(true),
    );
  });

  it("saves how Claude Code opens, in the same card", async () => {
    fireEvent.mouseDown(screen.getByLabelText("claudeOpenIn.label"));
    fireEvent.click(screen.getByRole("option", { name: "claudeOpenIn.options.terminal" }));

    expect(cachedPreference(claudePreference)?.openIn).toBe("terminal");
    await waitFor(() =>
      expect(screen.getByLabelText("claudeOpenIn.label").textContent).toBe("claudeOpenIn.options.terminal"),
    );
  });
});
