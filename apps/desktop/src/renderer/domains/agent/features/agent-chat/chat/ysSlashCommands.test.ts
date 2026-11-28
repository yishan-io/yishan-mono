import { afterEach, describe, expect, it, vi } from "vitest";
import { getCachedYsSlashCommands, loadYsSlashCommands } from "./ysSlashCommands";

const mocks = vi.hoisted(() => ({ listSkills: vi.fn() }));

vi.mock("../../../daemon/daemonAgentSessionProcedures", () => ({ listAgentSessionSkills: mocks.listSkills }));

afterEach(() => vi.clearAllMocks());

describe("ysSlashCommands", () => {
  it("offers the cwd's skills, sorted, and loads each cwd once", async () => {
    mocks.listSkills.mockResolvedValue([
      {
        name: "review",
        description: "Review a change",
        path: "/r/.agents/skills/review/SKILL.md",
        scope: "project",
        modelInvocable: true,
      },
      {
        name: "commit",
        description: "Write a commit",
        path: "/h/.agents/skills/commit/SKILL.md",
        scope: "user",
        modelInvocable: true,
      },
    ]);
    const [first, second] = await Promise.all([loadYsSlashCommands("/repo-a"), loadYsSlashCommands("/repo-a")]);
    expect(first).toBe(second);
    expect(first).toEqual([
      { id: "skill:commit", category: "skill", title: "/commit", description: "Write a commit", searchText: "commit" },
      { id: "skill:review", category: "skill", title: "/review", description: "Review a change", searchText: "review" },
    ]);
    expect(mocks.listSkills).toHaveBeenCalledTimes(1);
    expect(mocks.listSkills).toHaveBeenCalledWith({ cwd: "/repo-a" });
    expect(getCachedYsSlashCommands("/repo-a")).toBe(first);
    expect(first.some((command) => command.title === "/agents")).toBe(false);
  });

  it("offers nothing when the daemon cannot list skills", async () => {
    mocks.listSkills.mockRejectedValue(new Error("old daemon"));
    expect(await loadYsSlashCommands("/repo-b")).toEqual([]);
  });
});
