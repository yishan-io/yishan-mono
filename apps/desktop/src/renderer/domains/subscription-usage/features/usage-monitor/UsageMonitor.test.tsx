// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UsageMonitor } from "./UsageMonitor";

const mocked = vi.hoisted(() => ({ call: vi.fn() }));

vi.mock("@renderer/transport/daemon", () => ({ daemonClient: { call: mocked.call } }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

const inAnHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();

function snapshot(family: string, usedPercent: number): SubscriptionUsageSnapshot {
  return {
    family,
    status: "ok",
    source: "claude-statusline",
    observedAt: new Date().toISOString(),
    windows: [{ kind: "session", usedPercent, resetsAt: inAnHour }],
  };
}

function answer(snapshots: SubscriptionUsageSnapshot[]) {
  mocked.call.mockImplementation(async (method: string) => {
    if (method === "subscriptionUsage.list" || method === "subscriptionUsage.refresh") return { snapshots };
    throw new Error(`unexpected ${method}`);
  });
}

afterEach(() => {
  cleanup();
  mocked.call.mockReset();
});

describe("UsageMonitor", () => {
  it("shows each subscription's fullest window and opens the details", async () => {
    answer([snapshot("openai", 7), snapshot("anthropic", 42)]);
    renderWithQueryClient(<UsageMonitor />);

    const button = await screen.findByRole("button", { name: "subscriptionUsage.toggleLabel" });
    expect(button.textContent).toMatch(/42%.*7%/); // Claude first

    fireEvent.click(button);
    expect(await screen.findByText("subscriptionUsage.families.anthropic")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "subscriptionUsage.refresh" }));
    await waitFor(() => expect(mocked.call).toHaveBeenCalledWith("subscriptionUsage.refresh", undefined, 90_000));
  });

  it("stays hidden while no subscription has windows", async () => {
    answer([{ family: "openai", status: "not-signed-in", windows: [] }]);
    const { container } = renderWithQueryClient(<UsageMonitor />);
    await waitFor(() => expect(mocked.call).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
