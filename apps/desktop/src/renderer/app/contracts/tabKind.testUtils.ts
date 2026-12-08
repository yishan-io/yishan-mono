import { describe, expect, it, vi } from "vitest";
import type { TabKind } from "./tabs";

type TabKindLifecycleSetup = {
  kind: TabKind;
  /** Opens a new session for a distinct page and returns its key. */
  open: (name: string) => string;
  hasSession: (key: string) => boolean;
  isRevealPending: (key: string) => boolean;
};

/** The session lifecycle every session-backed TabKind shares: subscribe, close, reveal. */
export function describeTabKindLifecycle(name: string, setup: TabKindLifecycleSetup) {
  const { kind, open, hasSession, isRevealPending } = setup;

  describe(`${name} lifecycle`, () => {
    it("notifies subscribers when a session changes and stops after unsubscribe", () => {
      const listener = vi.fn();
      const stop = kind.subscribe(listener);

      open("a");
      expect(listener).toHaveBeenCalled();

      listener.mockClear();
      stop();
      open("b");
      expect(listener).not.toHaveBeenCalled();
    });

    it("removes the session when the tab is closed", () => {
      const key = open("a");

      kind.onClose(key);

      expect(hasSession(key)).toBe(false);
    });

    it("drops the reveal request once revealed", () => {
      const key = open("a");
      expect(isRevealPending(key)).toBe(true);

      kind.onRevealed?.(key);

      expect(isRevealPending(key)).toBe(false);
    });
  });
}
