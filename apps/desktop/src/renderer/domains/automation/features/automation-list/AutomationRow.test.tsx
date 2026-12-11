// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAutomation } from "../../testing/automationFixtures.testUtils";
import { AutomationRow } from "./AutomationRow";

vi.mock("@mui/material", async (importOriginal) => {
  const material = await importOriginal<typeof import("@mui/material")>();

  return {
    ...material,
    Tooltip: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <span data-testid="tooltip" data-title={title}>
        {children}
      </span>
    ),
  };
});

const mocked = vi.hoisted(() => ({
  pauseAutomation: vi.fn(),
  resumeAutomation: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/ui/automation/RunStatusIcon", () => ({
  RunStatusIcon: ({ status, size }: { status: string; size: number }) => (
    <span data-testid="automation-run-status-icon" data-size={size} data-status={status} />
  ),
}));

const automation = makeAutomation({
  lastRun: { status: "succeeded", finishedAt: "2026-07-22T00:01:00.000Z", errorCode: null, errorMessage: null },
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AutomationRow", () => {
  it("wraps a non-null last-run 14px icon in its translated caller-owned tooltip", async () => {
    seedProjects([]);

    renderWithQueryClient(
      <table>
        <tbody>
          <AutomationRow automation={automation} />
        </tbody>
      </table>,
    );

    const icon = screen.getByTestId("automation-run-status-icon");
    expect(icon.getAttribute("data-size")).toBe("14");
    expect(icon.getAttribute("data-status")).toBe("succeeded");

    expect(icon.closest("[data-testid='tooltip']")?.getAttribute("data-testid")).toBe("tooltip");
    expect(icon.closest("[data-testid='tooltip']")?.getAttribute("data-title")).toBe("automation.lastRun.succeeded");
  });
});
