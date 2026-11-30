// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserTabKind } from "./browserTabKind";
import { browserSessionStore } from "./state/browserSessionStore";

vi.mock("./features/browse/BrowserView", () => ({
  BrowserView: ({ sessionKey }: { sessionKey: string }) => <div data-testid="browser-view">{sessionKey}</div>,
}));

const initial = browserSessionStore.getState();
const element = (node: ReactNode) => node as ReactElement;
const open = (url: string, workspaceId = "w1") => browserSessionStore.getState().open({ workspaceId, url });

afterEach(() => {
  cleanup();
  browserSessionStore.setState(initial, true);
});

describe("browserTabKind", () => {
  it("offers one session per page with its title, favicon as icon, and reveal request", () => {
    const a = open("https://a.example");
    const b = open("https://b.example", "w2");
    browserSessionStore.getState().setTitle(a, "Page A");
    browserSessionStore.getState().setFaviconUrl(a, "https://a.example/icon.png");
    browserSessionStore.getState().clearReveal(b);

    expect(browserTabKind.getSessions()).toEqual([
      { key: a, workspaceId: "w1", title: "Page A", icon: "https://a.example/icon.png", reveal: true },
      { key: b, workspaceId: "w2", title: "Browser", icon: undefined, reveal: false },
    ]);
  });

  it("notifies subscribers when a page changes and stops after unsubscribe", () => {
    const listener = vi.fn();
    const stop = browserTabKind.subscribe(listener);

    const id = open("https://a.example");
    browserSessionStore.getState().setTitle(id, "Page A");
    expect(listener).toHaveBeenCalledTimes(2);

    listener.mockClear();
    stop();
    open("https://b.example");
    expect(listener).not.toHaveBeenCalled();
  });

  it("removes the session when the tab is closed", () => {
    const id = open("https://a.example");

    browserTabKind.onClose(id);

    expect(browserSessionStore.getState().sessions[id]).toBeUndefined();
  });

  it("drops the reveal request once revealed", () => {
    const id = open("https://a.example");

    browserTabKind.onRevealed?.(id);

    expect(browserSessionStore.getState().sessions[id]?.reveal).toBe(false);
  });

  it("does not keep the tab mounted through the shell: the page stays mounted by itself while hidden", () => {
    expect(browserTabKind.keepMounted).toBeUndefined();
  });

  describe("render", () => {
    it("renders the page for the session, shown while active and hidden otherwise", () => {
      const id = open("https://a.example");

      const { rerender } = render(element(browserTabKind.render(id, { focusRequestKey: 0, active: true })));
      expect(screen.getByTestId("browser-view").textContent).toBe(id);
      expect(screen.getByTestId("browser-view").parentElement?.style.display).toBe("");

      rerender(element(browserTabKind.render(id, { focusRequestKey: 0, active: false })));
      expect(screen.getByTestId("browser-view")).toBeTruthy();
      expect(getComputedStyle(screen.getByTestId("browser-view").parentElement as HTMLElement).display).toBe("none");
    });

    it("renders nothing once the session is gone", async () => {
      const id = open("https://a.example");
      const { container } = render(element(browserTabKind.render(id, { focusRequestKey: 0, active: true })));
      expect(screen.getByTestId("browser-view")).toBeTruthy();

      browserSessionStore.getState().remove(id);
      await Promise.resolve();

      expect(container.textContent).toBe("");
    });
  });
});
