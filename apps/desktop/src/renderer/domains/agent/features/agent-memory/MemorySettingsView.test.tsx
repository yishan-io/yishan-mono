import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemorySettingsView } from "./MemorySettingsView";

const mocked = vi.hoisted(() => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
  listModels: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => {
      switch (key) {
        case "common.modelPicker.providerListLabel":
          return "Model providers";
        case "common.modelPicker.searchAriaLabel":
          return "Search models";
        case "common.modelPicker.searchPlaceholder":
          return options?.count === 1 ? "Search 1 model" : `Search ${options?.count ?? 0} models`;
        case "common.modelPicker.providerCount":
          return options?.count === 1 ? "1 model" : `${options?.count ?? 0} models`;
        case "common.modelPicker.noModels":
          return "No models";
        case "common.modelPicker.noMatchingModels":
          return "No matching models";
        default:
          return key;
      }
    },
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "memory.getConfig": mocked.getConfig,
    "memory.updateConfig": mocked.updateConfig,
    "agentSession.listModels": mocked.listModels,
  })),
);

vi.mock("./MemoryEntriesView", () => ({ MemoryEntriesView: () => null }));
vi.mock("./MemoryFoldersView", () => ({ MemoryFoldersView: () => null }));

describe("MemorySettingsView", () => {
  beforeEach(() => {
    mocked.getConfig.mockReset();
    mocked.updateConfig.mockReset();
    mocked.listModels.mockReset();

    mocked.getConfig.mockResolvedValue({ model: "" });
    mocked.updateConfig.mockResolvedValue({ ok: true });
    mocked.listModels.mockResolvedValue({
      models: [
        { provider: "anthropic", id: "claude-sonnet-4", name: "claude-sonnet-4", reasoning: true },
        { provider: "openai", id: "gpt-5", name: "gpt-5", reasoning: true },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("uses the popup picker and loads the Yishan agent's models", async () => {
    renderWithQueryClient(<MemorySettingsView />);

    await waitFor(() => {
      expect(mocked.listModels).toHaveBeenCalled();
    });

    expect(screen.queryByText("settings.memory.summarizer.agentKind.label")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();

    const trigger = await screen.findByRole("button", {
      name: "settings.memory.summarizer.model.defaultOption",
    });
    expect(trigger).toBeTruthy();

    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);

    expect(screen.getByRole("searchbox", { name: "Search models" })).toBeTruthy();
    // The shared popup's add-provider entry stays opt-in: memory settings does not wire it.
    expect(screen.queryByText("common.modelPicker.addProvider")).toBeNull();
  });

  it("shows provider-stripped model names in the popup and persists the selected model", async () => {
    renderWithQueryClient(<MemorySettingsView />);

    const trigger = await screen.findByRole("button", {
      name: "settings.memory.summarizer.model.defaultOption",
    });

    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "OpenAI 1 model" }));

    expect(screen.getByRole("button", { name: "gpt-5" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "openai/gpt-5" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "gpt-5" }));

    await waitFor(() => {
      expect(mocked.updateConfig).toHaveBeenCalledWith({ model: "openai/gpt-5" });
    });
  });

  it("shows model fetch errors in the settings UI", async () => {
    mocked.listModels.mockRejectedValue(new Error("model fetch failed"));

    renderWithQueryClient(<MemorySettingsView />);

    expect(await screen.findByText("model fetch failed")).toBeTruthy();
  });

  it("goes back to the saved value when a change could not be saved", async () => {
    mocked.updateConfig.mockRejectedValueOnce(new Error("disk full"));
    renderWithQueryClient(<MemorySettingsView />);
    const trigger = await screen.findByRole("button", { name: "settings.memory.summarizer.model.defaultOption" });

    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "OpenAI 1 model" }));
    fireEvent.click(screen.getByRole("button", { name: "gpt-5" }));

    expect(await screen.findByText("disk full")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "settings.memory.summarizer.model.defaultOption" })).toBeTruthy();
  });

  it("does not show a separate refresh button", () => {
    renderWithQueryClient(<MemorySettingsView />);

    expect(screen.queryByRole("button", { name: "settings.memory.summarizer.model.refresh" })).toBeNull();
  });
});
