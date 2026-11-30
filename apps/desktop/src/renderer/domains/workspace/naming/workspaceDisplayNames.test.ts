import { describe, expect, it } from "vitest";
import {
  LOCAL_WORKSPACE_DISPLAY_NAME,
  resolveHydratedWorkspaceDisplayMetadata,
  resolveWorkspaceListDisplayName,
} from "./workspaceDisplayNames";

describe("workspaceDisplayNames", () => {
  it("maps primary workspaces to local display metadata", () => {
    expect(
      resolveHydratedWorkspaceDisplayMetadata({
        kind: "primary",
        branch: "main",
        localPath: "/tmp/repo",
      }),
    ).toEqual({
      name: LOCAL_WORKSPACE_DISPLAY_NAME,
      title: LOCAL_WORKSPACE_DISPLAY_NAME,
    });
  });

  it("uses branch until a hydrated managed workspace has a local path basename", () => {
    expect(
      resolveHydratedWorkspaceDisplayMetadata({
        kind: "worktree",
        branch: "branch-prefix/abcss",
        localPath: "",
      }),
    ).toEqual({
      name: "branch-prefix/abcss",
      title: "branch-prefix/abcss",
    });

    expect(
      resolveHydratedWorkspaceDisplayMetadata({
        kind: "worktree",
        branch: "branch-prefix/abcss",
        localPath: "/tmp/repo/.worktrees/abcss",
      }),
    ).toEqual({
      name: "branch-prefix/abcss",
      title: "abcss",
    });
  });

  it("prefers the name the user chose over the branch and path", () => {
    expect(
      resolveHydratedWorkspaceDisplayMetadata({
        kind: "worktree",
        branch: "feature/x",
        localPath: "/tmp/x",
        name: " Checkout flow ",
      }),
    ).toEqual({ name: "Checkout flow", title: "Checkout flow" });
  });

  it("names a folder after its path", () => {
    expect(resolveHydratedWorkspaceDisplayMetadata({ kind: "folder", localPath: "/tmp/notes" })).toEqual({
      name: "notes",
      title: "notes",
    });
  });

  it("uses local for left-pane rows that alias the project path", () => {
    expect(
      resolveWorkspaceListDisplayName(
        {
          id: "workspace-1",
          kind: "worktree",
          localPath: "/tmp/feature-a",
        },
        "workspace-1",
      ),
    ).toBe(LOCAL_WORKSPACE_DISPLAY_NAME);
  });
});
