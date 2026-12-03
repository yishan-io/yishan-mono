// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitFileEntryChange } from "../mutations/entryChanges";
import { fileSessionStore } from "../state/fileSessionStore";
import { startFileSessionSync } from "./fileSessionSync";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "file.read": async () => ({ content: "" }) });
});

const initialFiles = fileSessionStore.getState();
const initialAuthState = sessionStore.getState();

function workspace(id: string): WorkspaceRecord {
  return buildWorkspace({
    id,
    name: id,
    projectId: `repo-${id}`,
    sourceBranch: "main",
    branch: "main",
  });
}

const workspaceIds = () =>
  [...new Set(Object.values(fileSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("startFileSessionSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    fileSessionStore.getState().open({ workspaceId: "w1", path: "a.ts", view: "file", isPreview: false });
    fileSessionStore.getState().open({ workspaceId: "w1", path: "b.png", view: "media", isPreview: false });
    fileSessionStore.getState().open({ workspaceId: "w2", path: "a.ts", view: "file", isPreview: false });
    stop = startFileSessionSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    fileSessionStore.setState(initialFiles, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the file and media sessions of a workspace that leaves the list within the same scope", () => {
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1"]);
    seedWorkspaces([]);
    expect(workspaceIds()).toEqual([]);
  });

  it("closes the sessions at or under a deleted entry", () => {
    for (const path of ["src/a.ts", "src/sub/b.ts", "srcother.ts"]) {
      fileSessionStore.getState().open({ workspaceId: "w1", path, view: "file", isPreview: false });
    }

    emitFileEntryChange({ kind: "deleted", workspaceId: "w1", path: "src" });
    emitFileEntryChange({ kind: "deleted", workspaceId: "w1", path: "a.ts" });

    const open = Object.values(fileSessionStore.getState().sessions).map((s) => `${s.workspaceId}:${s.path}`);
    expect(open.sort()).toEqual(["w1:b.png", "w1:srcother.ts", "w2:a.ts"]);
  });

  it("keeps sessions when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("keeps sessions when another scope shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });
});
