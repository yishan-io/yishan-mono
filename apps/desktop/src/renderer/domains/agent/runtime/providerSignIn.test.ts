import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import type { AgentLoginEvent } from "@shared/contracts/agentLogin";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startProviderSignIn } from "./providerSignIn";

const mocks = vi.hoisted(() => ({
  listener: null as ((payload: unknown) => void) | null,
  unsubscribe: vi.fn(),
  login: vi.fn(),
  respond: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: (_topic: string, listener: (payload: unknown) => void) => {
    mocks.listener = listener;
    return mocks.unsubscribe;
  },
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.login": mocks.login,
    "agentSession.respondLogin": mocks.respond,
    "agentSession.cancelLogin": mocks.cancel,
  })),
);

const send = (loginId: string, event: AgentLoginEvent) =>
  mocks.listener?.({ loginId, provider: "openai-codex", event });

afterEach(() => vi.clearAllMocks());

describe("startProviderSignIn", () => {
  it("keeps events that arrive before the reply and delivers only its own", async () => {
    mocks.login.mockImplementation(async () => {
      send("mine", { type: "auth_url", url: "https://auth.test" });
      send("other", { type: "done" });
      return { loginId: "mine" };
    });
    const events: AgentLoginEvent[] = [];
    const signIn = await startProviderSignIn("openai-codex", (event) => events.push(event));
    send("mine", { type: "done" });
    send("other", { type: "progress", message: "x" });
    expect(events).toEqual([{ type: "auth_url", url: "https://auth.test" }, { type: "done" }]);

    await signIn.respond("p1", "browser");
    await signIn.cancel();
    expect(mocks.respond).toHaveBeenCalledWith({ loginId: "mine", promptId: "p1", value: "browser" });
    expect(mocks.cancel).toHaveBeenCalledWith({ loginId: "mine" });
    signIn.dispose();
    expect(mocks.unsubscribe).toHaveBeenCalled();
  });

  it("stops listening when the sign-in cannot start", async () => {
    mocks.login.mockRejectedValue(Object.assign(new Error("no"), { data: { reason: "LOGIN_UNSUPPORTED" } }));
    await expect(startProviderSignIn("deepseek", () => undefined)).rejects.toThrow("no");
    expect(mocks.unsubscribe).toHaveBeenCalled();
  });
});
