// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatPreference } from "../../../agent/queries/chatPreference";
import { SettingsView } from "./SettingsView";

// Lazy settings tabs load real feature modules under full-suite load; the
// default 5s per-test timeout is too tight for the first load.
vi.setConfig({ testTimeout: 30000 });

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "linux",
}));

vi.mock("@renderer/domains/notification/features/settings/NotificationSettingsView", () => ({
  NotificationSettingsView: () => <div data-testid="notification-settings-panel" />,
}));

describe("AgentChatWidthSettings search", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("matches Agent Chat Width as a distinct Appearance search result", async () => {
    seedPreference(chatPreference);
    render(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "fixed" },
    });

    const agentChatWidthResults = await screen.findAllByRole("button", {
      name: /settings\.appearance\.agentChat\.title/,
    });
    expect(agentChatWidthResults).toHaveLength(1);

    const agentChatWidthResult = screen.getByRole("button", {
      name: /settings\.appearance\.agentChat\.title/,
    });
    expect(agentChatWidthResult.textContent).toContain("settings.items.appearance");

    fireEvent.click(agentChatWidthResult);

    expect(
      await screen.findByLabelText("settings.appearance.agentChat.width.label", {}, { timeout: 30000 }),
    ).toBeTruthy();
  });
});
