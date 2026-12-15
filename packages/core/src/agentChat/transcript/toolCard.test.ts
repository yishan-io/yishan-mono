import { describe, expect, it } from "vitest";
import type { AgentMessage } from "../messageTypes";
import type { SubagentRun } from "../subagentRun";
import { type ToolCardInput, buildToolCard } from "./toolCard";

const build = (name: string, input: Partial<ToolCardInput> = {}, args: Record<string, unknown> = {}) =>
  buildToolCard({
    call: { type: "toolCall", id: "call", name, arguments: args },
    result: undefined,
    reported: undefined,
    runs: [],
    isTurnWorking: false,
    ...input,
  });
const result = (fields: Partial<AgentMessage> = {}): AgentMessage => ({
  id: "result",
  role: "toolResult",
  toolCallId: "call",
  content: "out",
  ...fields,
});

const run = (state: SubagentRun["state"], isComplete = true): SubagentRun => ({
  childSessionId: "child",
  agentId: "id",
  agentName: "reader",
  parentCallId: "call",
  state,
  isComplete,
});

describe("buildToolCard", () => {
  it("is pending until it has a result or a reported end", () => {
    expect(build("read")).toMatchObject({ executionState: "unknown", isPending: true, isLive: false, result: null });
    expect(build("read", { reported: "running" })).toMatchObject({ isPending: true, isLive: true });
    expect(build("read", { reported: "interrupted" })).toMatchObject({ isPending: false, isLive: false });
    expect(build("read", { result: result() })).toMatchObject({ executionState: "succeeded", isPending: false });
  });

  it("ends a background command's call once it started, and keeps the command's state beside it", () => {
    const started = result({ content: "Command running in background with ID: b1." });
    const running = build("Bash", { result: started, background: { status: "running" } }, { command: "sleep 9" });
    expect(running).toMatchObject({ isPending: false, isLive: false, backgroundCommand: { status: "running" } });
    const failed = { status: "failed", summary: "failed with exit code 3" } as const;
    const ended = build("Bash", { result: started, background: failed }, { command: "sleep 9" });
    expect(ended).toMatchObject({ isPending: false, isLive: false, isError: false, backgroundCommand: failed });
    expect(build("Bash", { result: started }, { command: "ls" })).not.toHaveProperty("backgroundCommand");
  });

  it("has a result to show only when the result says something", () => {
    expect(build("read", { result: result({ content: "" }) }).result).toBeNull();
    expect(build("read", { result: result({ content: "", details: { count: 1 } }) }).result).toEqual({
      text: "",
      details: { count: 1 },
      isError: false,
    });
    expect(build("read", { result: result({ isError: true }) }).result).toMatchObject({ text: "out", isError: true });
  });

  it.each([
    ["bash", { command: "ls" }, { kind: "bash", command: "ls" }],
    ["write", { path: "p" }, { kind: "diff", path: "p" }],
    ["bash", { command: " " }, { kind: "generic" }],
    ["web_fetch", { pages: [{ url: "a" }, { url: "b" }] }, { kind: "webFetch", urls: ["a", "b"] }],
    ["web_fetch", { pages: [{ url: "a" }, {}] }, { kind: "generic" }],
    ["workspace_find", {}, { kind: "workspace", toolName: "workspace_find" }],
    ["ls", {}, { kind: "ls" }],
    ["find", { pattern: "*.ts" }, { kind: "find", pattern: "*.ts" }],
    ["find", {}, { kind: "generic" }],
    ["task_search", { query: "q" }, { kind: "task" }],
    ["task_update", { id: "t" }, { kind: "task" }],
    ["task_link_workspace", { id: "t" }, { kind: "task" }],
    ["task_template_read", {}, { kind: "task" }],
    ["constructor", {}, { kind: "generic" }],
    ["mcp__open_computer_use__click", {}, { kind: "computerUse", server: "open_computer_use", tool: "click" }],
    ["mcp__open_computer_use__other", {}, { kind: "mcp", server: "open_computer_use", tool: "other" }],
    ["mcp__docs__click", {}, { kind: "mcp", server: "docs", tool: "click" }],
    ["mcp__docs", {}, { kind: "generic" }],
  ])("shows %s with %j", (name, args, renderer) => {
    expect(build(name, {}, args).renderer).toEqual(renderer);
  });

  it.each<[string, Partial<ToolCardInput>, string]>([
    ["preparing in a working turn", { isTurnWorking: true }, "preparing"],
    ["unknown when nothing more came", {}, "unknown"],
    ["queued while its run waits", { result: result(), runs: [run("pending", false)] }, "queued"],
    ["running over an accepted result", { result: result(), runs: [run("running", false)] }, "running"],
    ["completed", { runs: [run("succeeded")] }, "completed"],
    ["cancelled", { runs: [run("interrupted")] }, "cancelled"],
    ["failed", { runs: [run("failed")] }, "failed"],
    ["failed when the call itself failed", { result: result({ isError: true }) }, "failed"],
  ])("labels an Agent call %s", (_, input, label) => {
    expect(build("Agent", input).agentStatusLabel).toBe(label);
  });

  it("opens a finished sub-agent only", () => {
    expect(build("Agent", { runs: [run("running", false)] }).navigationTarget).toBeUndefined();
    expect(build("Agent", { runs: [run("succeeded")] }).navigationTarget).toEqual({
      childSessionId: "child",
      agentId: "id",
      title: "reader",
    });
    expect(build("read", { runs: [run("succeeded")] }).navigationTarget).toBeUndefined();
  });

  it("gives a call whose arguments are still streaming its own card, and a finished call without them the generic one", () => {
    const streaming = (name: string) =>
      buildToolCard({
        call: { type: "toolCall", id: "call", name, arguments: {}, isStreaming: true },
        result: undefined,
        reported: undefined,
        runs: [],
        isTurnWorking: true,
      }).renderer;

    expect(streaming("bash")).toEqual({ kind: "bash", command: "" });
    expect(streaming("edit")).toEqual({ kind: "diff", path: "" });
    expect(streaming("grep")).toEqual({ kind: "grep", pattern: "" });
    expect(streaming("web_fetch")).toEqual({ kind: "webFetch", urls: [""] });
    expect(streaming("ToolSearch")).toEqual({ kind: "toolSearch", mode: "search", subject: "" });
    expect(streaming("unknown_tool")).toEqual({ kind: "generic" });
    expect(build("bash").renderer).toEqual({ kind: "generic" });
    expect(build("ToolSearch").renderer).toEqual({ kind: "generic" });
  });

  it("gives Claude's ToolSearch its own card", () => {
    expect(build("ToolSearch", {}, { query: "select:mcp__yishan__task_read,WebSearch" }).renderer).toEqual({
      kind: "toolSearch",
      mode: "load",
      subject: "task_read, WebSearch",
    });
    expect(build("ToolSearch", {}, { query: "+slack send" }).renderer).toEqual({
      kind: "toolSearch",
      mode: "search",
      subject: "+slack send",
    });
  });
});
