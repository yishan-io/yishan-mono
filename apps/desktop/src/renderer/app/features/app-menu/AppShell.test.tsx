// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

const mocks = vi.hoisted(() => ({
  listener: undefined as ((status: string) => void) | undefined,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: (listener: (status: string) => void) => {
      mocks.listener = listener;
      listener("connected");
      return () => {
        mocks.listener = undefined;
      };
    },
  },
}));

vi.mock("../shortcuts/AppShortcutsProvider", () => ({
  AppShortcutsProvider: ({ children }: { children: ReactNode }) => children,
}));

afterEach(cleanup);

describe("AppShell", () => {
  it("renders outlet content", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppShell />}>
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
          <Route element={<AppShell />}>
            <Route path="/" element={<div>workspace-route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("progressbar")).toBeNull();
    act(() => mocks.listener?.("disconnected"));
    expect(screen.getByText("daemon.connection.reconnecting")).toBeTruthy();
  });
});
