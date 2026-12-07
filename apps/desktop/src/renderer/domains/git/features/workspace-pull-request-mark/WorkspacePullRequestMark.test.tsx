// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { GetPullRequestResult } from "@shared/contracts/generated/daemon";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pullRequestRightPanel } from "../../rightPanels";
import { WorkspacePullRequestMark } from "./WorkspacePullRequestMark";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

const ID = "ws-1";

function seed(result: GetPullRequestResult) {
  seedWorkspaces([{ id: ID, localPath: "/tmp/ws-1" }]);
  rendererQueryClient.setQueryData(["git-pull-request-current", ID], result);
}

function Badge() {
  const badge = pullRequestRightPanel.useBadge?.(ID);
  return <span data-testid="badge">{badge ? `${badge.count}${badge.isAlert ? " alert" : ""}` : ""}</span>;
}

function renderMark() {
  return render(
    <QueryClientProvider client={rendererQueryClient}>
      <WorkspacePullRequestMark workspaceId={ID} />
      <Badge />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("WorkspacePullRequestMark", () => {
  it("marks the pull request that waits for its author in red, and the PR panel alerts", () => {
    seed({ pullRequest: { number: 2, githubState: "OPEN", mergeable: "CONFLICTING" } });
    renderMark();

    const mark = screen.getByTestId(`workspace-pull-request-mark-${ID}`);
    expect(mark.getAttribute("aria-label")).toBe("#2 workspace.pr.attention.conflict");
    expect(screen.getByTestId("badge").textContent).toBe("1 alert");
  });

  it("shows nothing once the pull request ended", () => {
    seed({ pullRequest: { number: 3, githubState: "MERGED", status: "merged" } });
    renderMark();

    expect(screen.queryByTestId(`workspace-pull-request-mark-${ID}`)).toBeNull();
    expect(screen.getByTestId("badge").textContent).toBe("0");
  });

  it("counts an open pull request that needs nothing without the alert", () => {
    seed({ pullRequest: { number: 3, githubState: "OPEN", status: "open" } });
    renderMark();

    expect(screen.getByTestId("badge").textContent).toBe("1");
  });
});
