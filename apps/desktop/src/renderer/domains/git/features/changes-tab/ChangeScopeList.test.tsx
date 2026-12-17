// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { GitCommit, GitCommitComparison } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChangeScopeList } from "./ChangeScopeList";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => (options?.count === undefined ? key : `${key}:${options.count}`),
  }),
}));

function commit(index: number): GitCommit {
  return {
    hash: `hash-${index}`,
    shortHash: `h${index}`,
    authorName: "Ada",
    committedAt: "2026-12-17T00:00:00Z",
    subject: `Commit ${index}`,
    changedFiles: [],
  };
}

const comparison: GitCommitComparison = {
  currentBranch: "feature",
  targetBranch: "main",
  allChangedFiles: [],
  commits: [1, 2, 3, 4, 5, 6].map(commit),
};

afterEach(cleanup);

describe("ChangeScopeList", () => {
  it("folds earlier commits again after they were shown", () => {
    render(
      <ChangeScopeList
        comparison={comparison}
        targetBranch="main"
        uncommittedCount={0}
        selected="all"
        onSelect={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Commit 6/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /files\.git\.earlierCommits:3/ }));
    expect(screen.getByRole("button", { name: /Commit 6/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /files\.git\.fewerCommits/ }));
    expect(screen.queryByRole("button", { name: /Commit 6/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /files\.git\.fewerCommits/ })).toBeNull();
  });
});
