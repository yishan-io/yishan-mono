import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { expect, it, vi } from "vitest";
import { sandboxKeys } from "../queries/sandboxQueries";
import { startSandboxSync } from "./sandboxSync";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

it("marks only the domains of the chat that was refused one as stale, until it is stopped", () => {
  const bus = createDaemonEventTestBus();
  const keyOf = (sessionId: string) => sandboxKeys.chatDomains(getQueryScope(), sessionId);
  const isStale = (sessionId: string) => rendererQueryClient.getQueryState(keyOf(sessionId))?.isInvalidated;
  rendererQueryClient.setQueryData(keyOf("chat"), []);
  rendererQueryClient.setQueryData(keyOf("other"), []);
  const stop = startSandboxSync(bus.subscribe);

  bus.emit("sandbox.domains.blocked", { sessionId: "chat" });
  expect([isStale("chat"), isStale("other")]).toEqual([true, false]);

  stop();
  bus.emit("sandbox.domains.blocked", { sessionId: "other" });
  expect(isStale("other")).toBe(false);
});

it("marks only the writes of the chat that was refused one as stale", () => {
  const bus = createDaemonEventTestBus();
  const isStale = (key: readonly unknown[]) => rendererQueryClient.getQueryState(key)?.isInvalidated;
  const chat = sandboxKeys.chatWrites(getQueryScope(), "chat");
  const other = sandboxKeys.chatWrites(getQueryScope(), "other");
  const domains = sandboxKeys.chatDomains(getQueryScope(), "chat");
  for (const key of [chat, other, domains]) rendererQueryClient.setQueryData(key, []);
  const stop = startSandboxSync(bus.subscribe);

  bus.emit("sandbox.writes.blocked", { sessionId: "chat" });
  expect([isStale(chat), isStale(other), isStale(domains)]).toEqual([true, false, false]);
  stop();
});
