// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { handleAgentPiEvent } from "./agentChatPiEventHandler";

const store = () => agentChatStore.getState();
const execution = () => store().sessionsByTabId.tab?.toolExecutions.call;
const send = (event: Record<string, unknown>, sessionId = "session") =>
  handleAgentPiEvent({ tabId: "tab", sessionId, workspaceId: "workspace", event });
const event = (type: string, fields: Record<string, unknown> = {}) => ({
  type,
  toolCallId: "call",
  toolName: "read",
  ...fields,
});

beforeEach(() => {
  agentChatStore.setState({ sessionsByTabId: {} });
  store().initSession("tab", "session");
  store().appendMessage("tab", {
    id: "owner",
    role: "assistant",
    content: [{ type: "toolCall", id: "call", name: "read", arguments: {} }],
  });
});

it("records what execution events report without reading their payloads", () => {
  send(event("tool_execution_start", { args: {} }));
  expect(execution()).toBe("running");
  const poison = {
    toJSON() {
      throw new Error("Must not serialize execution payloads");
    },
  };

  send(event("tool_execution_update", { args: {}, partialResult: poison }));
  expect(execution()).toBe("running");
  send(event("tool_execution_end", { isError: false, result: poison }));
  expect(execution()).toBe("succeeded");
  expect(store().sessionsByTabId.tab?.messages).toHaveLength(1);
});

it("maps an explicit error end to failure", () => {
  send(event("tool_execution_end", { isError: true }));
  expect(execution()).toBe("failed");
});

it("ignores malformed, nested and foreign-session events", () => {
  const before = store().sessionsByTabId.tab;
  for (const fields of [
    {},
    { isError: "false" },
    { isError: 0 },
    { isError: false, toolCallId: " " },
    { isError: false, toolName: "" },
    { isError: false, toolCallId: "x".repeat(10000) },
    { isError: false, toolName: "x".repeat(10000) },
    { isError: false, parentToolCallId: "parent" },
    { isError: false, parentToolCallId: undefined },
  ])
    send(event("tool_execution_end", fields));
  send(event("tool_execution_start"), "foreign");
  expect(store().sessionsByTabId.tab).toBe(before);
});
