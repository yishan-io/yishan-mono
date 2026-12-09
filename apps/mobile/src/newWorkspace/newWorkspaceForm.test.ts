import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { creatableProjects, firstLine } from "./newWorkspaceForm";

const project = (id: string, patch: Partial<ProjectWithWorkspaces>, workspace: Record<string, unknown>) =>
  ({
    id,
    name: id,
    hidden: false,
    ...patch,
    workspaces: [{ id: `${id}-main`, kind: "primary", status: "active", localPath: `/code/${id}`, ...workspace }],
  }) as ProjectWithWorkspaces;

describe("creatableProjects", () => {
  it("keeps visible projects whose own checkout is a git repository, leaving out folder projects", () => {
    const projects = [
      project("app", {}, {}),
      project("hidden", { hidden: true }, {}),
      project("notes", { sourceType: "folder" }, { nonGit: true }),
      project("gone", {}, { localPath: "" }),
    ];
    expect(creatableProjects(projects).map((choice) => choice.projectId)).toEqual(["app"]);
  });
});

describe("firstLine", () => {
  it("names the work after its first line", () => {
    expect(firstLine("  Add pull to refresh\nkeep the scroll position")).toBe("Add pull to refresh");
  });
});
