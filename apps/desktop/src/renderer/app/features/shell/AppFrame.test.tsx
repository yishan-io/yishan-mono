// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppFrame } from "./AppFrame";

const mocks = vi.hoisted(() => ({
  listener: undefined as ((status: string) => void) | undefined,
  everConnected: true,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    wasEverConnected: () => mocks.everConnected,
    subscribeConnectionStatus: (listener: (status: string) => void) => {
      mocks.listener = listener;
      listener("connected");
      return () => {
        mocks.listener = undefined;
      };
    },
  },
}));

vi.mock("./shortcuts/ShortcutsProvider", () => ({
  ShortcutsProvider: ({ children }: { children: ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  mocks.everConnected = true;
});

function renderFrame() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route element={<AppFrame />}>
          <Route path="/" element={<div>workspace-route</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("AppFrame", () => {
  it("renders outlet content", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/" element={<div>workspace-route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("workspace-route")).toBeTruthy();
  });

  it("shows reconnect feedback while daemon is unavailable", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/" element={<div>workspace-route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("progressbar")).toBeNull();
    act(() => mocks.listener?.("disconnected"));
    expect(screen.getByText("daemon.connection.reconnecting")).toBeTruthy();
  });

  it("says nothing of reconnecting before the first connection", () => {
    mocks.everConnected = false;
    renderFrame();

    act(() => mocks.listener?.("connecting"));
    act(() => mocks.listener?.("disconnected"));
    expect(screen.queryByText("daemon.connection.reconnecting")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
