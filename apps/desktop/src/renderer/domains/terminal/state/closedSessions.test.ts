import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberClosedSession, resetClosedSessionsForTests, takeClosedSession } from "./closedSessions";

describe("closed sessions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetClosedSessionsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetClosedSessionsForTests();
  });

  it("answers yes once", () => {
    rememberClosedSession("tab-1");
    expect(takeClosedSession("tab-1")).toBe(true);
    expect(takeClosedSession("tab-1")).toBe(false);
  });

  it("forgets after a while", () => {
    rememberClosedSession("tab-expiring");
    vi.advanceTimersByTime(5001);
    expect(takeClosedSession("tab-expiring")).toBe(false);
  });

  it("remembers until then", () => {
    rememberClosedSession("tab-fresh");
    vi.advanceTimersByTime(4999);
    expect(takeClosedSession("tab-fresh")).toBe(true);
  });

  it("returns false for unknown sessions", () => {
    expect(takeClosedSession("never-recorded")).toBe(false);
  });
});
