import type { DaemonMethods } from "@shared/contracts/generated/daemon";
import { vi } from "vitest";

type DaemonCallHandlers = {
  [Method in keyof DaemonMethods]?: (params: DaemonMethods[Method]["params"]) => unknown;
};

/**
 * Builds a `@renderer/transport/daemon` module mock whose `daemonClient.call` answers daemon methods from `handlers`, keyed
 * by method name; an unhandled method rejects so a test never silently hits an unexpected call.
 *
 *   vi.mock("@renderer/transport/daemon", () => mockDaemonCalls({ "agentSession.start": mocks.startSession }));
 *
 * `handlers` may be a getter so hoisted `vi.mock` factories can read mocks defined later.
 */
export function mockDaemonCalls(handlers: DaemonCallHandlers | (() => DaemonCallHandlers)) {
  const call = vi.fn(async (method: keyof DaemonMethods, params?: unknown) => {
    const resolved = typeof handlers === "function" ? handlers() : handlers;
    const handler = resolved[method] as ((params: unknown) => unknown) | undefined;
    if (!handler) {
      throw new Error(`Unmocked daemon method: ${method}`);
    }
    return await handler(params);
  });
  return {
    daemonClient: {
      call,
      subscribe: vi.fn(() => () => {}),
      sendBinary: vi.fn(),
      subscribeBinary: vi.fn(() => () => {}),
      subscribeConnectionStatus: vi.fn(() => () => {}),
    },
  };
}
