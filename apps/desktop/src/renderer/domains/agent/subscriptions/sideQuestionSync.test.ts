import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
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
