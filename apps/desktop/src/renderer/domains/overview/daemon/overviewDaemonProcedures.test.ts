import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({
  tokenUsage: vi.fn(),
  modelBreakdown: vi.fn(),
  workspaceInsights: vi.fn(),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "overview.tokenUsage": rpc.tokenUsage,
    "overview.modelBreakdown": rpc.modelBreakdown,
    "overview.workspaceInsights": rpc.workspaceInsights,
  });
});

import {
  getOverviewModelBreakdown,
  getOverviewTokenUsage,
  getOverviewWorkspaceInsights,
} from "./overviewDaemonProcedures";

const seriesItem = {
  bucketStartUtc: "2026-11-20T00:00:00Z",
  totalTokens: 10,
  inputTokens: 4,
  outputTokens: 3,
  cachedInputTokens: 2,
  cachedWriteTokens: 1,
  turnCount: 1,
  toolCallCount: 2,
  totalCostUsd: 0.5,
};

const tokenUsage = {
  series: [seriesItem],
  cachedTotal: 2,
  cachedWriteTotal: 1,
  uncachedTotal: 7,
  grandTotal: 10,
  turnTotal: 1,
  toolCallTotal: 2,
  totalCostUsd: 0.5,
};

const insights = {
  closedWorkspaceCount: 1,
  averageLifetimeHours: null,
  lastClosedWorkspaces: [
    {
      id: "w1",
      projectId: "p1",
      projectName: "p1",
      branch: null,
      createdAt: "2026-11-19T00:00:00Z",
      closedAt: "2026-11-20T00:00:00Z",
      lifetimeHours: 24,
      totalTokens: 5,
      totalCostUsd: 0,
    },
  ],
  primaryWorkspaceCount: 0,
  primaryWorkspaceTokens: 0,
  topPrimaryWorkspaces: [],
};

describe("overview daemon procedures", () => {
  beforeEach(() => {
    rpc.tokenUsage.mockReset();
    rpc.modelBreakdown.mockReset();
    rpc.workspaceInsights.mockReset();
  });

  it("sends the overview scope and omits empty project/organization ids", async () => {
    rpc.tokenUsage.mockResolvedValue(tokenUsage);

    await expect(
      getOverviewTokenUsage({ range: "30d", projectId: "", organizationId: "org-1", granularity: "hour" }),
    ).resolves.toEqual(tokenUsage);
    expect(rpc.tokenUsage).toHaveBeenCalledWith({
      range: "30d",
      organizationId: "org-1",
      granularity: "hour",
    });
  });

  it("returns model breakdown and workspace insights as sent", async () => {
    const model = {
      modelNormalized: "opus",
      agentKind: "claude",
      totalTokens: 1,
      inputTokens: 1,
      outputTokens: 0,
      totalCostUsd: 0,
      percentage: 100,
    };
    rpc.modelBreakdown.mockResolvedValue({ models: [model] });
    rpc.workspaceInsights.mockResolvedValue(insights);

    await expect(getOverviewModelBreakdown({ range: "7d" })).resolves.toEqual({ models: [model] });
    await expect(getOverviewWorkspaceInsights({ range: "7d", projectId: "p1" })).resolves.toEqual(insights);
    expect(rpc.workspaceInsights).toHaveBeenLastCalledWith({ range: "7d", projectId: "p1" });
  });
});
