// @vitest-environment jsdom

import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatPreference } from "../../queries/chatPreference";
import { AgentChatWidthSettingsView } from "./AgentChatWidthSettingsView";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": async ({ value }) => ({ found: true, value }) });
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key.replace("settings.appearance.agentChat.", "") }),
}));

beforeEach(() => {
  seedPreference(chatPreference);
  render(<AgentChatWidthSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("AgentChatWidthSettingsView", () => {
  it("saves and shows the selected width", async () => {
    fireEvent.mouseDown(screen.getByLabelText("width.label"));
    fireEvent.click(screen.getByRole("option", { name: "width.options.full" }));

    expect(cachedPreference(chatPreference)?.width).toBe("full");
    await waitFor(() => expect(screen.getByRole("combobox", { hidden: true }).textContent).toBe("width.options.full"));
  });
});
