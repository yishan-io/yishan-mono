import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../state/sessionStore";
import { startAuthExpiredSync } from "./authExpiredSync";

const listeners = vi.hoisted(() => new Set<() => void>());
vi.mock("@renderer/transport/rest/client", () => ({
  onAuthExpired: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
}));

const initialSessionState = sessionStore.getState();

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
});

describe("startAuthExpiredSync", () => {
  it("marks a signed-in account expired and leaves a signed-out one alone", () => {
    const stop = startAuthExpiredSync();
    sessionStore.getState().setStatus("signed-in");
    for (const listener of listeners) listener();
    expect(sessionStore.getState().status).toBe("expired");

    sessionStore.getState().setStatus("signed-out");
    for (const listener of listeners) listener();
    expect(sessionStore.getState().status).toBe("signed-out");
    stop();
    expect(listeners.size).toBe(0);
  });
});
