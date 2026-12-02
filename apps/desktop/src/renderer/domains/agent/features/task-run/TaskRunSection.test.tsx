// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listModels: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "agent.listModels": mocks.listModels });
});

import { TaskRunSection } from "./TaskRunSection";

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TaskRunSection", () => {
  it("loads Pi models regardless of the configured default agent", async () => {
    mocks.listModels.mockResolvedValue({ models: [] });

    render(
      <TaskRunSection
        taskPrompt=""
        onTaskPromptChange={() => {}}
        taskModel=""
        onTaskModelChange={() => {}}
        isCreatingWorkspace={false}
      />,
    );

    await waitFor(() => {
      expect(mocks.listModels).toHaveBeenCalledWith({ agentKind: "pi" });
    });
    expect(screen.queryByText("Agent")).toBeNull();
  });

  it("reports prompt edits to the owner of the draft", async () => {
    mocks.listModels.mockResolvedValue({ models: [] });
    const onTaskPromptChange = vi.fn();

    render(
      <TaskRunSection
        taskPrompt=""
        onTaskPromptChange={onTaskPromptChange}
        taskModel=""
        onTaskModelChange={() => {}}
        isCreatingWorkspace={false}
      />,
    );
    await waitFor(() => expect(mocks.listModels).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText("Task description / prompt"), {
      target: { value: "Investigate flaky tests" },
    });

    expect(onTaskPromptChange).toHaveBeenCalledWith("Investigate flaky tests");
  });
});
