// @vitest-environment jsdom

import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notificationPreference } from "../../queries/notificationPreference";
import { NotificationSettingsView } from "./NotificationSettingsView";

const mocks = vi.hoisted(() => ({ show: vi.fn(), playSound: vi.fn(), setPreference: vi.fn() }));
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({ notifications: { show: mocks.show, playSound: mocks.playSound } }),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": mocks.setPreference });
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key.replace("org.settings.notifications.", "") }),
}));

const settings = () => cachedPreference(notificationPreference);

beforeEach(() => {
  mocks.show.mockResolvedValue({ sent: true });
  mocks.playSound.mockResolvedValue({ played: true });
  mocks.setPreference.mockImplementation(async ({ value }) => ({ found: true, value }));
  seedPreference(notificationPreference, {});
  render(<NotificationSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("NotificationSettingsView", () => {
  it("shows only the switch and the event choices, and hides the events when off", async () => {
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.queryByText("soundEnabled")).toBeNull();
    expect(screen.queryByText("osEnabled")).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: "enabled" }));
    await waitFor(() => expect(screen.queryByText("events.title")).toBeNull());
    expect(settings()?.enabled).toBe(false);
    await waitFor(() => expect(mocks.setPreference).toHaveBeenCalledOnce());
  });

  it("turns event types off and on", async () => {
    const checkbox = () => screen.getByRole<HTMLInputElement>("checkbox", { name: "events.runFailed" });

    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().checked).toBe(false));
    expect(settings()?.enabledEventTypes).toEqual(["run-finished", "pending-question", "pull-request"]);

    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().checked).toBe(true));
  });

  it("previews a notification and hides its result after a while", async () => {
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "preview.button events.runFinished" }));
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(mocks.show).toHaveBeenCalledWith({ title: "preview.runFinished", body: "preview.body", silent: true });
    expect(mocks.playSound).toHaveBeenCalledWith({ soundId: "chime", volume: 1 });
    expect(screen.getByLabelText("preview.status.success")).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.queryByLabelText("preview.status.success")).toBeNull();
  });

  it("shows that a preview was blocked", async () => {
    mocks.show.mockResolvedValue({ sent: false });
    fireEvent.click(screen.getByRole("button", { name: "preview.button events.pullRequest" }));

    expect(await screen.findByLabelText("preview.status.failed")).toBeTruthy();
  });
});
