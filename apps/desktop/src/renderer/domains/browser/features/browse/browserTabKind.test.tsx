// @vitest-environment jsdom

import { describeTabKindLifecycle } from "@renderer/app/contracts/tabKind.testUtils";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserSessionStore } from "../../state/browserSessionStore";
import { browserTabKind } from "./browserTabKind";

vi.mock("./BrowserView", () => ({
  BrowserView: ({ sessionKey }: { sessionKey: string }) => <div data-testid="browser-view">{sessionKey}</div>,
}));

const initial = browserSessionStore.getState();
const element = (node: ReactNode) => node as ReactElement;
const open = (url: string, workspaceId = "w1") => browserSessionStore.getState().open({ workspaceId, url });

afterEach(() => {
  cleanup();
  browserSessionStore.setState(initial, true);
});

describeTabKindLifecycle("browserTabKind", {
  kind: browserTabKind,
  open: (name) => open(`https://${name}.example`),
  hasSession: (key) => browserSessionStore.getState().sessions[key] !== undefined,
  isRevealPending: (key) => browserSessionStore.getState().sessions[key]?.shouldSelect === true,
});

describe("browserTabKind", () => {
  it("offers one session per page with its title, favicon as icon, and reveal request", () => {
    const a = open("https://a.example");
    const b = open("https://b.example", "w2");
    browserSessionStore.getState().setTitle(a, "Page A");
    browserSessionStore.getState().setFaviconUrl(a, "https://a.example/icon.png");
    browserSessionStore.getState().clearReveal(b);

    expect(browserTabKind.getSessions()).toEqual([
      { key: a, workspaceId: "w1", title: "Page A", icon: "https://a.example/icon.png", shouldSelect: true },
      { key: b, workspaceId: "w2", title: "Browser", icon: undefined, shouldSelect: false },
    ]);
  });

  it("does not keep the tab mounted through the shell: the page stays mounted by itself while hidden", () => {
    expect(browserTabKind.keepMounted).toBeUndefined();
  });

  describe("render", () => {
    it("renders the page for the session, shown while active and hidden otherwise", () => {
      const id = open("https://a.example");

      const { rerender } = render(element(browserTabKind.render(id, { active: true })));
      expect(screen.getByTestId("browser-view").textContent).toBe(id);
      expect(screen.getByTestId("browser-view").parentElement?.style.display).toBe("");

      rerender(element(browserTabKind.render(id, { active: false })));
      expect(screen.getByTestId("browser-view")).toBeTruthy();
      expect(getComputedStyle(screen.getByTestId("browser-view").parentElement as HTMLElement).display).toBe("none");
    });

    it("renders nothing once the session is gone", async () => {
      const id = open("https://a.example");
      const { container } = render(element(browserTabKind.render(id, { active: true })));
      expect(screen.getByTestId("browser-view")).toBeTruthy();

      browserSessionStore.getState().remove(id);
      await Promise.resolve();

      expect(container.textContent).toBe("");
    });
  });
});
