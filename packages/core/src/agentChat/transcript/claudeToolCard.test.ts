import { describe, expect, it } from "vitest";
import { buildToolCard } from "./toolCard";
import type { ToolRenderer } from "./types";

type Call = { args?: Record<string, unknown>; text?: string; isError?: boolean; isStreaming?: boolean };

const describeCall = (name: string, { args = {}, text, isError = false, isStreaming }: Call): ToolRenderer =>
  buildToolCard({
    call: { type: "toolCall", id: "call", name, arguments: args, isStreaming },
    result:
      text === undefined ? undefined : { id: "r", role: "toolResult", toolCallId: "call", content: text, isError },
    reported: undefined,
    runs: [],
    isTurnWorking: false,
  }).renderer;

describe("Claude Code tools with the one-line card", () => {
  const stopped = JSON.stringify({
    message: "Successfully stopped task: b3q (go test ./...)",
    task_id: "b3q",
    task_type: "local_bash",
    command: "go test ./...",
  });

  it.each<[string, Call, { subject: string; output: string }]>([
    ["the task id before a result", {}, { subject: "b3q", output: "" }],
    [
      "the stopped command",
      { text: stopped },
      { subject: "go test ./...", output: "Successfully stopped task: b3q (go test ./...)" },
    ],
    ["the task id over a plain text result", { text: "Stopped" }, { subject: "b3q", output: "Stopped" }],
    ["the task id over broken JSON", { text: '{"command": ' }, { subject: "b3q", output: '{"command": ' }],
    ["the task id over JSON without a message", { text: '{"a":1}' }, { subject: "b3q", output: '{"a":1}' }],
    [
      "the task id and error of a failed stop",
      { text: "No task", isError: true },
      { subject: "b3q", output: "No task" },
    ],
  ])("names a TaskStop by %s", (_, call, shown) => {
    expect(describeCall("TaskStop", { args: { task_id: "b3q" }, ...call })).toEqual({
      kind: "claudeTool",
      tool: "TaskStop",
      detail: "",
      ...shown,
    });
  });

  it.each<[string, Record<string, unknown>, { subject: string; detail: string }]>([
    ["Skill", { skill: "run" }, { subject: "run", detail: "" }],
    ["Skill", { skill: "run", args: "the app" }, { subject: "run", detail: "the app" }],
    ["WebSearch", { query: "q", mode: "standard" }, { subject: "q", detail: "" }],
    ["SendMessage", { to: "a9", summary: "s", message: "m" }, { subject: "s", detail: "m" }],
    ["SendMessage", { to: "a9", message: "m" }, { subject: "m", detail: "" }],
    ["Monitor", { description: "CI", command: "sleep 1" }, { subject: "CI", detail: "sleep 1" }],
    ["Monitor", { command: "sleep 1" }, { subject: "sleep 1", detail: "" }],
  ])("describes %s called with %j", (tool, args, shown) => {
    expect(describeCall(tool, { args })).toEqual({ kind: "claudeTool", tool, output: "", ...shown });
  });

  it("shows the message of a SendMessage result instead of its JSON", () => {
    const text = JSON.stringify({ success: true, message: "Queued", pin: { id: "a9" } });
    expect(describeCall("SendMessage", { args: { message: "m" }, text })).toMatchObject({ output: "Queued" });
  });

  it.each(["TaskStop", "Skill", "WebSearch", "SendMessage", "Monitor"])(
    "keeps the card of a streaming %s call, and gives one without usable arguments the generic card",
    (tool) => {
      expect(describeCall(tool, { isStreaming: true })).toMatchObject({ kind: "claudeTool", subject: "" });
      expect(describeCall(tool, {})).toEqual({ kind: "generic" });
      expect(describeCall(tool, { args: { query: 1, skill: null, message: {} }, text: "bad", isError: true })).toEqual({
        kind: "generic",
      });
    },
  );
});
