import { getSupportedThinkingLevels, getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import type { UIRequest } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import type { AgentPendingUiRequest } from "../chat/types";
import {
  toAgentMessage,
  toAgentModel,
  toAgentStreamEvent,
  toPendingUiRequest,
  toSessionStats,
  toUiAnswer,
} from "./ysWireMapping";

const assistant: AgentSessionMessage = {
  role: "assistant",
  messageId: "m2",
  entryId: "e2",
  timestamp: 2,
  content: [
    { type: "thinking", thinking: "consider" },
    { type: "text", text: "Listing files." },
    { type: "toolCall", id: "call-1", name: "ls", arguments: { path: "." } },
  ],
  provider: "deepseek",
  model: "deepseek-flash",
  usage: { input: 10, output: 5, cacheRead: 3584, cacheWrite: 0, totalTokens: 3599, costUsd: 0.002 },
  stopReason: "toolUse",
};

describe("toAgentMessage", () => {
  it("maps an assistant message with its blocks and usage cost", () => {
    const message = toAgentMessage(assistant);
    expect(message).toMatchObject({ id: "m2", role: "assistant", stopReason: "toolUse", timestamp: 2 });
    expect(message?.content).toEqual(assistant.content);
    expect(message?.usage).toMatchObject({
      input: 10,
      output: 5,
      cacheRead: 3584,
      totalTokens: 3599,
      cost: { total: 0.002 },
    });
  });

  it("maps user, tool result and custom messages", () => {
    const user = toAgentMessage({
      role: "user",
      messageId: "m1",
      timestamp: 1,
      content: [{ type: "text", text: "list files" }],
    });
    expect(user).toMatchObject({ id: "m1", role: "user" });
    const tool = toAgentMessage({
      role: "toolResult",
      messageId: "m3",
      timestamp: 3,
      toolCallId: "call-1",
      toolName: "ls",
      content: [{ type: "text", text: "a.txt" }],
      isError: false,
      details: { count: 1 },
    });
    expect(tool).toMatchObject({
      role: "toolResult",
      toolCallId: "call-1",
      toolName: "ls",
      isError: false,
      details: { count: 1 },
    });
    const custom = toAgentMessage({
      role: "custom",
      messageId: "m5",
      timestamp: 5,
      customType: "note",
      content: [{ type: "text", text: "done" }],
      display: true,
    });
    expect(custom).toMatchObject({ role: "custom", customType: "note", display: true });
  });

  it("leaves compaction summaries out of the transcript", () => {
    expect(
      toAgentMessage({ role: "compactionSummary", messageId: "m4", timestamp: 4, summary: "s", tokensBefore: 4096 }),
    ).toBeNull();
  });
});

describe("toAgentStreamEvent", () => {
  const delta = { type: "message_delta" as const, messageId: "m2", contentIndex: 1 };
  it("maps block starts and text and thinking fragments", () => {
    expect(toAgentStreamEvent({ ...delta, kind: "text", phase: "start" })).toEqual({
      type: "text_start",
      contentIndex: 1,
    });
    expect(toAgentStreamEvent({ ...delta, kind: "text", phase: "delta", delta: "Hi" })).toEqual({
      type: "text_delta",
      contentIndex: 1,
      delta: "Hi",
    });
    expect(toAgentStreamEvent({ ...delta, kind: "thinking", phase: "delta", delta: "hm" })).toEqual({
      type: "thinking_delta",
      contentIndex: 1,
      delta: "hm",
    });
    expect(toAgentStreamEvent({ ...delta, kind: "toolCall", phase: "start", toolCallId: "c", toolName: "ls" })).toEqual(
      {
        type: "toolcall_start",
        contentIndex: 1,
        toolCallId: "c",
        toolName: "ls",
      },
    );
  });

  it("skips tool-call fragments and block ends, which message_end supersedes", () => {
    expect(toAgentStreamEvent({ ...delta, kind: "toolCall", phase: "delta", delta: '{"pa' })).toBeNull();
    expect(toAgentStreamEvent({ ...delta, kind: "text", phase: "end" })).toBeNull();
  });
});

describe("questions", () => {
  const choice: UIRequest = {
    requestId: "r1",
    question: {
      kind: "choice",
      text: "Which DB?",
      context: "for tests",
      options: [{ title: "sqlite" }, { title: "postgres", description: "bigger" }],
      allowFreeform: true,
    },
  };

  it("maps a single choice to a select with described options", () => {
    expect(toPendingUiRequest(choice)).toEqual({
      id: "r1",
      method: "select",
      title: "Which DB?",
      message: "for tests",
      options: [
        { index: 1, value: "sqlite", label: "sqlite" },
        { index: 2, value: "postgres", label: "postgres", description: "bigger" },
      ],
      allowFreeform: true,
      selectionMode: "single",
    });
  });

  it("maps a multiple choice to the multi-select input and reads numbers or titles back", () => {
    const multiple = toPendingUiRequest({ ...choice, question: { ...choice.question, allowMultiple: true } });
    expect(multiple).toMatchObject({ method: "input", selectionMode: "multiple" });
    expect(toUiAnswer(multiple, { value: "2, 1, 2" })).toEqual({ selections: ["postgres", "sqlite"] });
    expect(toUiAnswer(multiple, { value: "postgres" })).toEqual({ selections: ["postgres"] });
    expect(toUiAnswer(multiple, { value: "neither, really" })).toEqual({ text: "neither, really" });
  });

  it("keeps every question of a set beside the first one's fields", () => {
    const name = { kind: "text", text: "Name?" };
    const set = toPendingUiRequest({ ...choice, more: [name] });
    expect(set).toMatchObject({ id: "r1", title: "Which DB?", questions: [choice.question, name] });
    expect(toPendingUiRequest(choice).questions).toBeUndefined();
  });

  it("maps answers for every kind", () => {
    const select = toPendingUiRequest(choice);
    expect(toUiAnswer(select, { value: "postgres" })).toEqual({ selections: ["postgres"] });
    expect(toUiAnswer(select, { customText: "mysql" })).toEqual({ text: "mysql" });
    expect(toUiAnswer(select, { cancelled: true })).toEqual({ cancelled: true });
    const confirm: AgentPendingUiRequest = toPendingUiRequest({
      requestId: "r2",
      question: { kind: "confirm", text: "Sure?" },
    });
    expect(toUiAnswer(confirm, { confirmed: true })).toEqual({ confirmed: true });
    const text = toPendingUiRequest({ requestId: "r3", question: { kind: "text", text: "Name?", placeholder: "you" } });
    expect(text).toMatchObject({ method: "input", placeholder: "you" });
    expect(toUiAnswer(text, { value: "zhe" })).toEqual({ text: "zhe" });
  });
});

describe("toSessionStats", () => {
  it("maps tokens and cost, and context usage when the window is known", () => {
    const wire = {
      messages: 4,
      userMessages: 1,
      assistantMessages: 2,
      toolCalls: 1,
      tokens: { input: 10, output: 5, cacheRead: 3, cacheWrite: 0, totalTokens: 18, costUsd: 0.5 },
      contextWindowUsed: 32000,
    };
    expect(toSessionStats(wire, 128000)).toEqual({
      tokens: { input: 10, output: 5, cacheRead: 3, cacheWrite: 0, total: 18 },
      cost: 0.5,
      contextUsage: { tokens: 32000, contextWindow: 128000, percent: 25 },
    });
    expect(toSessionStats(wire, undefined).contextUsage).toBeUndefined();
  });
});

describe("toAgentModel", () => {
  it("keeps a custom endpoint's mark and name for the model picker", () => {
    const base = { provider: "test", id: "m", name: "M", reasoning: false, supportsImages: false };
    expect(toAgentModel({ ...base, custom: true, providerName: "Test GW" })).toEqual({
      id: "m",
      name: "M",
      provider: "test",
      custom: true,
      providerName: "Test GW",
      reasoning: false,
    });
    expect(toAgentModel(base)).toEqual({ id: "m", name: "M", provider: "test", reasoning: false });
  });

  it("marks the levels a Claude Code model does not take as unsupported", () => {
    const model = toAgentModel({
      provider: "anthropic",
      id: "opus",
      name: "Opus",
      reasoning: true,
      supportsImages: true,
      thinkingLevels: ["low", "high", "max"],
    });
    expect(getSupportedThinkingLevels(model)).toEqual(["low", "high", "max"]);
  });

  it("keeps a ys model's levels and the provider's names for them", () => {
    const model = toAgentModel({
      provider: "openai",
      id: "gpt",
      name: "GPT",
      reasoning: true,
      supportsImages: true,
      thinkingLevels: ["off", "minimal", "low", "medium", "high", "xhigh"],
      thinkingLevelLabels: { off: "none", minimal: "low" },
    });
    expect(getThinkingLevelOptions(model).map((option) => option.label)).toEqual([
      "none",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
  });
});
