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
const soundSelect = (event: string) => screen.getByRole("combobox", { name: `events.${event} soundSelection` });
const previewButton = (sound: string) => screen.findByRole("button", { name: `sounds.${sound} preview.soundButton` });

beforeEach(() => {
  mocks.show.mockResolvedValue({ sent: true });
  mocks.playSound.mockResolvedValue({ played: true });
  mocks.setPreference.mockImplementation(async ({ value }) => ({ found: true, value }));
  seedPreference(notificationPreference, { volume: 0.5 });
  render(<NotificationSettingsView />);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("NotificationSettingsView", () => {
  it("saves a change and hides the settings that no longer apply", async () => {
    fireEvent.click(screen.getByRole("switch", { name: "soundEnabled" }));
    await waitFor(() => expect(screen.queryByText("volume")).toBeNull());
    expect(settings()).toMatchObject({ soundEnabled: false, volume: 0.5 });

    fireEvent.click(screen.getByRole("switch", { name: "enabled" }));
    await waitFor(() => expect(screen.queryByText("events.title")).toBeNull());
    expect(settings()?.enabled).toBe(false);
    await waitFor(() => expect(mocks.setPreference).toHaveBeenCalledTimes(2));
  });

  it("turns event types off and on", async () => {
    const checkbox = () => screen.getByRole<HTMLInputElement>("checkbox", { name: "events.runFailed" });

    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().checked).toBe(false));
    expect(settings()?.enabledEventTypes).toEqual(["run-finished", "pending-question", "pull-request", "automation"]);

    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().checked).toBe(true));
  });

  it("saves and plays a newly selected sound", async () => {
    fireEvent.mouseDown(soundSelect("pendingQuestion"));
    fireEvent.click(await screen.findByRole("option", { name: "sounds.zip" }));

    await waitFor(() => expect(mocks.playSound).toHaveBeenCalledWith({ soundId: "zip", volume: 0.5 }));
    expect(settings()?.eventSounds["pending-question"]).toBe("zip");
  });

  it("plays one sound at a time and only the latest one asked for meanwhile", async () => {
    let finishFirst = () => {};
    mocks.playSound.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = () => resolve({ played: true });
        }),
    );
    fireEvent.mouseDown(soundSelect("runFailed"));
    const alert = await previewButton("alert");

    fireEvent.click(alert);
    await waitFor(() => expect(alert.getAttribute("aria-busy")).toBe("true"));
    fireEvent.click(await previewButton("pop"));
    fireEvent.click(await previewButton("chime"));
    expect(mocks.playSound).toHaveBeenCalledTimes(1);

    finishFirst();
    await waitFor(() => expect(mocks.playSound).toHaveBeenCalledTimes(2));
    expect(mocks.playSound).toHaveBeenLastCalledWith({ soundId: "chime", volume: 0.5 });
    await waitFor(() => expect(alert.getAttribute("aria-busy")).toBe("false"));
    expect(settings()?.eventSounds["run-failed"]).toBe("alert");
  });

  it("tells that a sound did not play", async () => {
    mocks.playSound.mockResolvedValue({ played: false });
    fireEvent.mouseDown(soundSelect("runFailed"));
    fireEvent.click(await previewButton("alert"));

    expect(await screen.findByText("errors.previewSoundFailed")).toBeTruthy();
  });

  it("previews a notification and hides its result after a while", async () => {
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "preview.button" }));
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(mocks.show).toHaveBeenCalledWith({ title: "preview.runFinished", body: "preview.body", silent: true });
    expect(screen.getByLabelText("preview.status.success")).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.queryByLabelText("preview.status.success")).toBeNull();
  });

  it("shows that a preview was blocked", async () => {
    mocks.show.mockResolvedValue({ sent: false });
    fireEvent.click(screen.getByRole("button", { name: "preview.button" }));

    expect(await screen.findByLabelText("preview.status.failed")).toBeTruthy();
  });
});
