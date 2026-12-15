import type { Status } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import { type SetupToolId, type ToolCheck, areRequiredToolsReady, toToolChecks } from "./toolChecks";

function status(toolId: string, fields: Partial<Status> = {}): Status {
  return { toolId, category: "integration", label: toolId, installed: true, statusDetail: "", ...fields };
}

function byId(statuses: Status[] | undefined, platform: NodeJS.Platform = "darwin"): Record<SetupToolId, ToolCheck> {
  const checks = toToolChecks(statuses, platform);
  const find = (toolId: SetupToolId) => {
    const check = checks.find((candidate) => candidate.toolId === toolId);
    if (!check) throw new Error(`no check for ${toolId}`);
    return check;
  };
  return { git: find("git"), github: find("github"), claude: find("claude"), yishan: find("yishan") };
}

describe("toToolChecks", () => {
  it("lists git, GitHub, Claude Code and the Yishan CLI in order, as unknown before statuses load", () => {
    const checks = toToolChecks(undefined, "darwin");
    expect(checks.map((check) => [check.toolId, check.required, check.state, check.steps])).toEqual([
      ["git", true, "unknown", []],
      ["github", true, "unknown", []],
      ["claude", false, "unknown", []],
      ["yishan", false, "unknown", []],
    ]);
  });

  it("gives no command for a missing Yishan CLI, which the page installs itself", () => {
    const { yishan } = byId([status("yishan", { installed: false })]);
    expect(yishan).toMatchObject({ state: "missing", steps: [] });
    expect(byId([status("yishan", { managedInstall: true })]).yishan).toMatchObject({
      state: "ready",
      managedInstall: true,
    });
  });

  it("marks installed tools ready, keeping version and account", () => {
    const checks = byId([
      status("git", { version: "2.47.1" }),
      status("github", { authenticated: true, account: "octo" }),
      status("claude"),
    ]);
    expect(checks.git).toMatchObject({ state: "ready", version: "2.47.1", steps: [] });
    expect(checks.github).toMatchObject({ state: "ready", account: "octo", steps: [] });
    expect(checks.claude).toMatchObject({ state: "ready", steps: [] });
  });

  it("gives the macOS install command, then the login, for missing tools", () => {
    const checks = byId([status("git", { installed: false }), status("github", { installed: false })]);
    expect(checks.git).toMatchObject({
      state: "missing",
      steps: [{ kind: "install", command: "xcode-select --install" }],
    });
    expect(checks.github.steps).toEqual([
      { kind: "install", command: "brew install gh" },
      { kind: "login", command: "gh auth login" },
    ]);
    // A tool the daemon does not report at all is unknown, not missing.
    expect(checks.claude.state).toBe("unknown");
  });

  it("gives the Linux install commands on Linux", () => {
    const checks = byId([status("git", { installed: false }), status("github", { installed: false })], "linux");
    expect(checks.git.steps[0]?.command).toBe("sudo apt install git");
    expect(checks.github.steps[0]?.command).toBe("sudo apt install gh");
  });

  it("asks only for the login when gh is installed but logged out", () => {
    const checks = byId([status("github", { authenticated: false })]);
    expect(checks.github).toMatchObject({ state: "loggedOut", steps: [{ kind: "login", command: "gh auth login" }] });
    expect(byId([status("github")]).github.state).toBe("loggedOut");
  });

  it("never asks for a Claude Code login check, only how to install and sign in", () => {
    expect(byId([status("claude", { authenticated: false })]).claude.state).toBe("ready");
    expect(byId([status("claude", { installed: false })]).claude.steps.map((step) => step.kind)).toEqual([
      "install",
      "login",
    ]);
  });
});

describe("areRequiredToolsReady", () => {
  it("needs git and a logged-in gh, and ignores Claude Code", () => {
    const ready = [status("git"), status("github", { authenticated: true }), status("claude", { installed: false })];
    expect(areRequiredToolsReady(toToolChecks(ready, "darwin"))).toBe(true);

    const loggedOut = [status("git"), status("github", { authenticated: false })];
    expect(areRequiredToolsReady(toToolChecks(loggedOut, "darwin"))).toBe(false);
    expect(areRequiredToolsReady(toToolChecks(undefined, "darwin"))).toBe(false);
  });
});
