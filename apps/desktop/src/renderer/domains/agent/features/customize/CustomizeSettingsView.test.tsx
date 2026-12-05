import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomizeSettingsView } from "./CustomizeSettingsView";

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({})));

describe("CustomizeSettingsView", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the skills and agents tabs and defaults to skills", () => {
    renderWithQueryClient(<CustomizeSettingsView />);

    expect(screen.queryByText("settings.customize.panels.extensions")).toBeNull();
    expect(screen.getByText("settings.customize.panels.skills")).toBeTruthy();
    expect(screen.getByText("settings.customize.panels.agents")).toBeTruthy();
    expect(screen.getByTestId("skills-settings-panel")).toBeTruthy();
  });

  it("deep-links to the agents panel via the focus prop", () => {
    renderWithQueryClient(<CustomizeSettingsView focus="agents" />);

    expect(screen.getByTestId("agents-settings-panel")).toBeTruthy();
    expect(screen.queryByTestId("skills-settings-panel")).toBeNull();
  });

  it("deep-links to the skills panel via the focus prop", () => {
    renderWithQueryClient(<CustomizeSettingsView focus="skills" />);

    expect(screen.getByTestId("skills-settings-panel")).toBeTruthy();
    expect(screen.queryByTestId("agents-settings-panel")).toBeNull();
  });
});
