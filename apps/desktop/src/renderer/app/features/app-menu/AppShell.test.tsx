// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

const mocks = vi.hoisted(() => ({
  useDaemonConnectionMonitor: vi.fn(() => "connected"),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../runtime/useDaemonConnectionMonitor", () => ({
  useDaemonConnectionMonitor: mocks.useDaemonConnectionMonitor,
}));

vi.mock("../../runtime/AppShortcutsProvider", () => ({
  AppShortcutsProvider: ({ children }: { children: ReactNode }) => children,
}));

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
    mocks.useDaemonConnectionMonitor.mockReturnValueOnce("disconnected");

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>workspace-route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("daemon.connection.reconnecting")).toBeTruthy();
  });
});
