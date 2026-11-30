import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../daemon/overviewDaemonProcedures", () => ({
  getOverviewTokenUsage: vi.fn(),
  getOverviewModelBreakdown: vi.fn(),
  getOverviewWorkspaceInsights: vi.fn(),
}));

import type { QueryScope } from "@renderer/domains/session";
import * as procedures from "../daemon/overviewDaemonProcedures";
import { type OverviewFilters, overviewKeys, overviewQueries, withProjectNames } from "./overviewQueries";

const daemon = {
  getTokenUsage: vi.mocked(procedures.getOverviewTokenUsage),
  getModelBreakdown: vi.mocked(procedures.getOverviewModelBreakdown),
  getWorkspaceInsights: vi.mocked(procedures.getOverviewWorkspaceInsights),
};

const tokenUsage = {
  series: [],
  cachedTotal: 2,
  cachedWriteTotal: 1,
  uncachedTotal: 7,
  grandTotal: 10,
  turnTotal: 3,
  toolCallTotal: 4,
  totalCostUsd: 1.25,
};

const workspaceItem = { branch: null, createdAt: "2026-11-19T00:00:00Z", totalTokens: 1, totalCostUsd: 0 };
const insights = {
  closedWorkspaceCount: 1,
  averageLifetimeHours: 2,
  lastClosedWorkspaces: [
    {
      ...workspaceItem,
      id: "c1",
      projectId: "p1",
      projectName: "p1",
      closedAt: "2026-11-20T00:00:00Z",
      lifetimeHours: 2,
    },
  ],
  primaryWorkspaceCount: 1,
  primaryWorkspaceTokens: 1,
  topPrimaryWorkspaces: [{ ...workspaceItem, id: "w1", projectId: "gone", projectName: "gone" }],
};

const scope: QueryScope = { userId: "u1", daemonId: "d1", organizationId: null };
const filters: OverviewFilters = { range: "7d", projectId: undefined };

describe("overviewQueries", () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    daemon.getTokenUsage.mockResolvedValue(tokenUsage);
    daemon.getModelBreakdown.mockResolvedValue({ models: [] });
    daemon.getWorkspaceInsights.mockResolvedValue(insights);
  });

  it("loads from the daemon without a selected organization", async () => {
    const result = await client.fetchQuery(overviewQueries.tokenUsage(scope, filters));

    expect(daemon.getTokenUsage).toHaveBeenCalledWith({
      range: "7d",
      projectId: undefined,
      organizationId: undefined,
      granularity: "day",
    });
    expect(result.grandTotal).toBe(10);
    expect(result.totalCostUsd).toBe(1.25);
  });

  it("forwards range, project and the scope's organization", async () => {
    await client.fetchQuery(
      overviewQueries.modelBreakdown({ ...scope, organizationId: "org-1" }, { range: "90d", projectId: "p1" }),
    );

    expect(daemon.getModelBreakdown).toHaveBeenCalledWith({ range: "90d", projectId: "p1", organizationId: "org-1" });
  });

  it("surfaces daemon failures as query errors", async () => {
    daemon.getTokenUsage.mockRejectedValue(new Error("daemon websocket closed"));

    await expect(client.fetchQuery(overviewQueries.tokenUsage(scope, filters))).rejects.toThrow(
      "daemon websocket closed",
    );
  });

  it("keys every query under the scope so one invalidation reaches them all", () => {
    const all = overviewKeys.all(scope);
    for (const key of [
      overviewKeys.tokenUsage(scope, filters),
      overviewKeys.modelBreakdown(scope, filters),
      overviewKeys.workspaceInsights(scope, filters),
    ]) {
      expect(key.slice(0, all.length)).toEqual([...all]);
    }
    expect(overviewKeys.all({ ...scope, organizationId: "org-2" })).not.toEqual(all);
  });
});

describe("withProjectNames", () => {
  it("resolves project names from the project list and keeps the stored fallback", () => {
    const result = withProjectNames(insights, [{ id: "p1", name: "Project One" }]);

    expect(result.lastClosedWorkspaces[0]?.projectName).toBe("Project One");
    expect(result.topPrimaryWorkspaces[0]?.projectName).toBe("gone");
  });
});
