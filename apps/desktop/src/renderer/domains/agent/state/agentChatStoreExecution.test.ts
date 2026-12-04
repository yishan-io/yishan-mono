import { beforeEach, expect, it } from "vitest";
import type { AgentMessage } from "../chat/agentChatTypes";
import { agentChatStore } from "./agentChatStore";

const store = () => agentChatStore.getState();
const executions = () => store().sessionsByTabId.tab?.toolExecutions;
const cards = () =>
  store().sessionsByTabId.tab?.rows.flatMap((row) =>
    row.kind === "turn" ? row.blocks.flatMap((block) => (block.kind === "group" ? block.members : [])) : [],
  );
const execute = (callId: string, state: "running" | "succeeded" | "failed") =>
  store().applyToolExecution("tab", { callId, name: "read", state });
const owner = (callId: string): AgentMessage => ({
  id: `owner-${callId}`,
  role: "assistant",
  content: [{ type: "toolCall", id: callId, name: "read", arguments: {} }],
});

beforeEach(() => {
  agentChatStore.setState({ sessionsByTabId: {} });
  store().initSession("tab", "session");
});

it("shows an execution that was reported before its call arrived", () => {
  execute("early", "succeeded");
  expect(store().sessionsByTabId.tab?.rows).toEqual([]);
  store().appendMessage("tab", owner("early"));
  expect(cards()).toMatchObject([{ callId: "early", executionState: "succeeded" }]);
});

it("does not notify when an update reports the state already known", () => {
  execute("call", "running");
  const before = store().sessionsByTabId.tab;
  execute("call", "running");
  expect(store().sessionsByTabId.tab).toBe(before);
});

it("lets the result decide over what was reported", () => {
  store().appendMessage("tab", owner("call"));
  execute("call", "running");
  store().appendMessage("tab", { id: "r", role: "toolResult", toolCallId: "call", content: "no", isError: true });
  expect(cards()).toMatchObject([{ executionState: "failed", isError: true, isPending: false }]);
});

it("ends only the executions that still run", () => {
  execute("running", "running");
  execute("done", "failed");
  store().settleToolExecutions("tab", "interrupted");
  expect(executions()).toEqual({ running: "interrupted", done: "failed" });
  execute("next", "running");
  store().settleToolExecutions("tab", "settled");
  expect(executions()).toEqual({ running: "interrupted", done: "failed" });
});
