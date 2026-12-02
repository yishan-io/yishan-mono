import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectPath } from "../projectRules";

// @vitest-environment jsdom
import { getProjects } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { updateProjectConfig } from "./projectCommands";

const mocks = vi.hoisted(() => ({ projectRpc: vi.fn(), request: vi.fn() }));
vi.mock("@renderer/rpc/client", async () =>
  (await import("@renderer/rpc/clientMock.testUtils")).withTypedCall({
    // Project mutations go to the daemon; route them to their own mock so the
    // other daemon calls keep their exact call lists.
    request: (method: string, ...args: unknown[]) =>
      method.startsWith("project.") && method !== "project.listWithWorkspaces"
        ? mocks.projectRpc(method, ...args)
        : mocks.request(method, ...args),
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
  }),
);

const shownPath = () => projectPath(getProjects()[0] ?? { workspaces: [] });

beforeEach(() => {
  vi.resetAllMocks();
  sessionStore.setState({ selectedOrganizationId: "org", daemonId: "node", currentUserId: "actor" });
  seedProjects([
    {
      id: "project",
      name: "Old",
      organizationId: "org",
      contextEnabled: false,
      taskPrefix: "KEEP",
      repoKey: "stable",
    },
  ]);
  seedWorkspaces([
    {
      id: "primary",
      projectId: "project",
      kind: "primary",
      nodeId: "node",
      name: "local",
      branch: "main",
      sourceBranch: "main",
      localPath: "/old",
      state: "error",
      health: "path-missing",
    },
  ]);
  mocks.projectRpc.mockResolvedValue({ name: "Saved", contextEnabled: false });
  mocks.request.mockImplementation(async (method: string) => {
    if (method === "git.inspectPath") return { isGitRepository: true, repositoryRoot: "/new" };
    if (method === "workspace.openProject") return { opened: ["primary"], skipped: [], errors: [] };
    return {};
  });
});

// Keep calls typed against the command so this also verifies its public input contract.
const savePath = (localPath = "/new") => updateProjectConfig("project", { name: "Saved", localPath });

describe("project config primary path", () => {
  it("validates then saves the path before awaiting daemon reconciliation", async () => {
    let finishOpen!: (value: unknown) => void;
    mocks.request.mockImplementation(async (method: string) => {
      if (method === "git.inspectPath") return { isGitRepository: true, repositoryRoot: "/new" };
      return new Promise((resolve) => {
        finishOpen = resolve;
      });
    });
    const saving = savePath(" /alias/subdir/ ");
    await vi.waitFor(() => expect(finishOpen).toBeTypeOf("function"));
    expect(mocks.projectRpc).toHaveBeenCalledWith(
      "project.update",
      expect.objectContaining({ organizationId: "org", projectId: "project", name: "Saved", localPath: "/new" }),
    );
    expect(mocks.request).toHaveBeenCalledWith("git.inspectPath", { path: "/alias/subdir/" });
    expect(mocks.request).toHaveBeenCalledWith("workspace.openProject", {
      workspaces: [
        {
          workspaceId: "primary",
          worktreePath: "/new",
          projectId: "project",
          orgId: "org",
          kind: "primary",
        },
      ],
    });
    expect(mocks.request.mock.invocationCallOrder[0]).toBeLessThan(mocks.projectRpc.mock.invocationCallOrder[0] ?? 0);
    expect(mocks.projectRpc.mock.invocationCallOrder[0]).toBeLessThan(mocks.request.mock.invocationCallOrder[1] ?? 0);
    expect(shownPath()).toBe("/old");
    finishOpen({ opened: ["primary"], skipped: [], errors: [] });
    await saving;
    expect(getProjects()[0]).toMatchObject({
      id: "project",
      name: "Saved",
      taskPrefix: "KEEP",
      repoKey: "stable",
    });
    expect(shownPath()).toBe("/new");
    expect(getWorkspaces()).toHaveLength(1);
    expect(getWorkspaces()[0]).toMatchObject({
      id: "primary",
      projectId: "project",
      nodeId: "node",
      kind: "primary",
      localPath: "/new",
      state: "active",
    });
    expect(getWorkspaces()[0]?.health).toBeUndefined();
  });

  it.each([undefined, " /old "])("preserves config-only behavior for unchanged/absent path %s", async (localPath) => {
    await updateProjectConfig("project", { name: "Saved", localPath });
    const body = mocks.projectRpc.mock.calls[0]?.[1];
    expect(body).toMatchObject({ name: "Saved" });
    expect(body?.localPath).toBeUndefined();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(getProjects()[0]).toMatchObject({ name: "Saved" });
    expect(shownPath()).toBe("/old");
  });

  it("allows an unchanged empty remote path without inspection or path payload", async () => {
    seedProjects(getProjects().map((project) => ({ ...project, repoUrl: "https://example.com/project" })));
    seedWorkspaces([]);
    await savePath("  ");
    expect(mocks.projectRpc.mock.calls[0]?.[1]?.localPath).toBeUndefined();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(getProjects()[0]?.name).toBe("Saved");
  });

  it("selects the current daemon primary even when a foreign primary comes first", async () => {
    const primary = getWorkspaces()[0];
    if (!primary) throw new Error("Expected a primary workspace fixture");
    seedWorkspaces([{ ...primary, id: "foreign", nodeId: "foreign-node" }, primary]);
    await savePath();
    expect(mocks.projectRpc.mock.calls[0]?.[1]).toMatchObject({ localPath: "/new" });
    expect(getWorkspaces()[0]?.localPath).toBe("/old");
    expect(getWorkspaces()[1]?.localPath).toBe("/new");
  });

  it.each(["inspection", "PUT", "config PUT", "reconcile"])(
    "invalidates scope changes during %s, including away and back",
    async (stage) => {
      for (const field of ["currentUserId", "selectedOrganizationId", "daemonId"] as const) {
        for (const shouldReturn of [false, true]) {
          const original = sessionStore.getState()[field];
          let finish!: () => void;
          const pending = new Promise<void>((resolve) => {
            finish = resolve;
          });
          mocks.request.mockImplementation(async (method: string) => {
            if (
              (stage === "inspection" && method === "git.inspectPath") ||
              (stage === "reconcile" && method === "workspace.openProject")
            )
              await pending;
            return method === "git.inspectPath"
              ? { isGitRepository: true, repositoryRoot: "/new" }
              : { opened: ["primary"], errors: [] };
          });
          mocks.projectRpc.mockImplementation(async () => {
            if (stage === "PUT" || stage === "config PUT") await pending;
            return { name: "Saved", contextEnabled: true, repoKey: "stable" };
          });
          mocks.request.mockClear();
          mocks.projectRpc.mockClear();
          const saving = updateProjectConfig("project", {
            name: "Saved",
            localPath: stage === "config PUT" ? undefined : "/new",
            contextEnabled: true,
          });
          await vi.waitFor(() => {
            if (stage === "inspection")
              expect(mocks.request).toHaveBeenCalledWith("git.inspectPath", expect.anything());
            if (stage === "PUT" || stage === "config PUT") expect(mocks.projectRpc).toHaveBeenCalledTimes(1);
            if (stage === "reconcile")
              expect(mocks.request).toHaveBeenCalledWith("workspace.openProject", expect.anything());
          });
          sessionStore.setState({ [field]: "changed" });
          if (shouldReturn) sessionStore.setState({ [field]: original });
          finish();
          await saving;
          // Read the project cache of the scope the save started in.
          sessionStore.setState({ [field]: original });
          if (stage === "inspection") expect(mocks.projectRpc).not.toHaveBeenCalled();
          if (stage !== "reconcile")
            expect(mocks.request.mock.calls.map(([method]) => method)).toEqual(
              stage === "config PUT" ? [] : ["git.inspectPath"],
            );
          expect(mocks.request).not.toHaveBeenCalledWith("workspace.syncContextLink", expect.anything());
          expect(getProjects()[0]).toMatchObject({ name: "Old", contextEnabled: false });
          expect(shownPath()).toBe("/old");
          expect(getWorkspaces()[0]?.localPath).toBe("/old");
          sessionStore.setState({ [field]: original });
        }
      }
    },
  );

  it("rejects invalid git target before any API save", async () => {
    mocks.request.mockResolvedValue({ isGitRepository: false });
    await expect(savePath()).rejects.toThrow(/git/i);
    expect(mocks.projectRpc).not.toHaveBeenCalled();
    expect(shownPath()).toBe("/old");
  });

  it.each([undefined, "", "   "])("rejects missing canonical root %s from older daemons", async (repositoryRoot) => {
    mocks.request.mockResolvedValue({ isGitRepository: true, repositoryRoot });
    await expect(savePath()).rejects.toThrow(/canonical.*root.*daemon/i);
    expect(mocks.projectRpc).not.toHaveBeenCalled();
    expect(mocks.request.mock.calls.map(([method]) => method)).toEqual(["git.inspectPath"]);
    expect(shownPath()).toBe("/old");
    expect(getWorkspaces()[0]?.localPath).toBe("/old");
  });

  it("rejects inspection failures before API save", async () => {
    mocks.request.mockRejectedValue(new Error("missing directory"));
    await expect(savePath()).rejects.toThrow("missing directory");
    expect(mocks.projectRpc).not.toHaveBeenCalled();
  });

  it.each(["errors", "transport"])("rejects daemon %s after backend save and allows retry", async (failure) => {
    mocks.request.mockImplementation(async (method: string) => {
      if (method === "git.inspectPath") return { isGitRepository: true, repositoryRoot: "/new" };
      if (failure === "transport") throw new Error("daemon unavailable");
      return { opened: [], skipped: [], errors: ["path sync failed"] };
    });
    await expect(savePath()).rejects.toThrow(/sync failed|unavailable/);
    expect(mocks.projectRpc).toHaveBeenCalledTimes(1);
    expect(shownPath()).toBe("/old");
    expect(getWorkspaces()[0]).toMatchObject({ localPath: "/old", state: "error" });
    mocks.request.mockImplementation(async (method: string) =>
      method === "git.inspectPath"
        ? { isGitRepository: true, repositoryRoot: "/new" }
        : { opened: [], skipped: ["primary"], errors: [] },
    );
    await savePath();
    expect(mocks.projectRpc).toHaveBeenCalledTimes(2);
    expect(shownPath()).toBe("/new");
  });

  it("does not report success for an unconfirmed daemon result", async () => {
    mocks.request.mockImplementation(async (method: string) =>
      method === "git.inspectPath"
        ? { isGitRepository: true, repositoryRoot: "/new" }
        : { opened: [], skipped: [], errors: [] },
    );
    await expect(savePath()).rejects.toThrow(/did not confirm/);
    expect(shownPath()).toBe("/old");
  });

  it("does not reconcile when the backend rejects", async () => {
    mocks.projectRpc.mockRejectedValue(new Error("API denied"));
    await expect(savePath()).rejects.toThrow("API denied");
    expect(mocks.request.mock.calls.map(([method]) => method)).toEqual(["git.inspectPath"]);
  });

  it.each(["no-org", "no-primary", "managed", "no-node", "foreign-node", "blank"])(
    "rejects %s without a save",
    async (scenario) => {
      const projects = getProjects();
      if (scenario === "no-org") sessionStore.setState({ selectedOrganizationId: undefined });
      if (scenario === "no-primary") seedWorkspaces([]);
      if (scenario === "managed") seedWorkspaces(getWorkspaces().map((ws) => ({ ...ws, kind: "worktree" })));
      if (scenario === "no-node") sessionStore.setState({ daemonId: undefined });
      if (scenario === "foreign-node") sessionStore.setState({ daemonId: "another-host" });
      // The project is cached per scope; keep it visible in the changed one.
      if (scenario !== "no-primary" && scenario !== "managed") seedProjects(projects);
      await expect(savePath(scenario === "blank" ? "  " : "/new")).rejects.toThrow();
      expect(mocks.projectRpc).not.toHaveBeenCalled();
      // A project's path is its primary workspace's, so it is gone with the workspace.
      expect(shownPath()).toBe(scenario === "no-primary" ? "" : "/old");
    },
  );
});
