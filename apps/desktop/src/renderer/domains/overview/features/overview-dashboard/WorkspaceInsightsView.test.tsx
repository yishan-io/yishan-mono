// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClosedWorkspacesView, PrimaryWorkspacesView } from "./WorkspaceInsightsView";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));

const insightsQuery = vi.hoisted(() => ({ current: { isPending: false, data: undefined as unknown } }));

vi.mock("../../hooks/useOverviewData", () => ({
  useOverviewWorkspaceInsights: () => insightsQuery.current,
}));

const INSIGHTS = {
  closedWorkspaceCount: 4,
  averageLifetimeHours: 0.2,
  lastClosedWorkspaces: [
    {
      id: "a",
      projectId: "p",
      projectName: "dsp-server",
      branch: "claude-test-4",
      createdAt: "2026-12-01T00:00:00Z",
      closedAt: "2026-12-01T00:00:00Z",
      lifetimeHours: 0,
      totalTokens: 96_800,
      totalCostUsd: 0.15,
    },
  ],
  primaryWorkspaceCount: 1,
  primaryWorkspaceTokens: 1_000,
  topPrimaryWorkspaces: [],
};

describe("workspace insights cards", () => {
  afterEach(() => {
    cleanup();
    insightsQuery.current = { isPending: false, data: undefined };
  });

  it("puts the closed workspaces' count and average lifetime beside the title, then lists them", () => {
    insightsQuery.current = { isPending: false, data: INSIGHTS };

    render(<ClosedWorkspacesView />);

    expect(screen.getByText("overview.workspaceInsights.closedTitle")).toBeTruthy();
    expect(screen.getByText('overview.workspaceInsights.closedSummary {"count":4,"lifetime":"12m"}')).toBeTruthy();
    expect(screen.getByText("claude-test-4")).toBeTruthy();
    expect(screen.getByText("$0.15")).toBeTruthy();
  });

  it("puts the primary workspaces' count and tokens beside the title, and says when there are none", () => {
    insightsQuery.current = { isPending: false, data: INSIGHTS };

    render(<PrimaryWorkspacesView />);

    expect(screen.getByText('overview.workspaceInsights.primarySummary {"count":1,"tokens":"1.0K"}')).toBeTruthy();
    expect(screen.getByText("overview.workspaceInsights.noPrimary")).toBeTruthy();
  });

  it("shows loading under the title while the insights load", () => {
    insightsQuery.current = { isPending: true, data: undefined };

    render(<ClosedWorkspacesView />);

    expect(screen.getByText("overview.workspaceInsights.loading")).toBeTruthy();
  });
});
