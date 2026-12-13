import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { SideQuestion } from "@yishan-io/core/daemon/generated";
import { expect, it, vi } from "vitest";
import { sideQuestionKeys } from "../queries/sideQuestionQueries";
import { startSideQuestionSync } from "./sideQuestionSync";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

it("marks only the changed chat's side questions as stale, until it is stopped", () => {
  const bus = createDaemonEventTestBus();
  const keyOf = (sessionId: string) => sideQuestionKeys.list(getQueryScope(), sessionId);
  const isStale = (sessionId: string) => rendererQueryClient.getQueryState(keyOf(sessionId))?.isInvalidated;
  rendererQueryClient.setQueryData(keyOf("chat"), []);
  rendererQueryClient.setQueryData(keyOf("other"), []);
  const stop = startSideQuestionSync(bus.subscribe);

  bus.emit("sideQuestion.changed", { sessionId: "chat", sideQuestionId: "q1" });
  expect([isStale("chat"), isStale("other")]).toEqual([true, false]);

  stop();
  bus.emit("sideQuestion.changed", { sessionId: "other", sideQuestionId: "q2" });
  expect(isStale("other")).toBe(false);
});

it("shows the text so far of a running answer, and leaves a finished one alone", () => {
  const bus = createDaemonEventTestBus();
  const key = sideQuestionKeys.list(getQueryScope(), "chat");
  const exchange = (id: string, state: "running" | "done") => ({ id, state, question: "why?", answer: "", askedAt: 1 });
  rendererQueryClient.setQueryData(key, [
    { id: "q1", sessionId: "chat", createdAt: 1, exchanges: [exchange("e1", "done"), exchange("e2", "running")] },
    { id: "q2", sessionId: "chat", createdAt: 1, exchanges: [exchange("e3", "running")] },
  ]);
  const stop = startSideQuestionSync(bus.subscribe);
  const progress = (sessionId: string, exchangeId: string) =>
    bus.emit("sideQuestion.progress", { sessionId, sideQuestionId: "q1", exchangeId, text: "Because" });

  progress("chat", "e1");
  progress("chat", "e2");
  progress("not loaded", "e2");
  stop();

  const answers = rendererQueryClient
    .getQueryData<SideQuestion[]>(key)
    ?.map((item) => item.exchanges.map(({ answer }) => answer));
  expect(answers).toEqual([["", "Because"], [""]]);
  expect(rendererQueryClient.getQueryData(sideQuestionKeys.list(getQueryScope(), "not loaded"))).toBeUndefined();
});
