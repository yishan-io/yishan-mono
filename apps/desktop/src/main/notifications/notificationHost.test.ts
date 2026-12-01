import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  existsSync: vi.fn(() => true),
  runCommand: vi.fn(),
  notifications: [] as Array<{ options: unknown; handlers: Record<string, () => void>; show: () => void }>,
}));

vi.mock("node:fs", () => ({ existsSync: mocks.existsSync }));
vi.mock("../runtime/process", () => ({ runCommand: mocks.runCommand }));
vi.mock("electron", () => ({
  Notification: vi.fn(function NotificationMock(this: (typeof mocks.notifications)[number], options: unknown) {
    this.options = options;
    this.handlers = {};
    this.show = vi.fn();
    Object.assign(this, {
      on: (event: string, listener: () => void) => {
        this.handlers[event] = listener;
      },
    });
    mocks.notifications.push(this);
  }),
  systemPreferences: {},
}));

import { createNotificationHost } from "./notificationHost";
import { buildSoundCommands } from "./notificationSound";

describe("createNotificationHost", () => {
  beforeEach(() => {
    mocks.existsSync.mockReset().mockReturnValue(true);
    mocks.runCommand.mockReset().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    mocks.notifications.length = 0;
  });

  it("shows a native notification and returns an id", () => {
    const result = createNotificationHost().dispatch({ title: "Run finished", body: "done", silent: true });

    expect(result).toEqual({ sent: true, notificationId: expect.any(String) });
    expect(mocks.notifications[0]?.options).toEqual({ title: "Run finished", body: "done", silent: true });
    expect(mocks.notifications[0]?.show).toHaveBeenCalledOnce();
  });

  it("plays the mapped sound file", async () => {
    await expect(createNotificationHost().playSound({ soundId: "chime", volume: 0.7 })).resolves.toEqual({
      played: true,
    });

    const command = mocks.runCommand.mock.calls[0]?.[0] as string[];
    expect(command.at(-1)).toMatch(/notification-sounds[\\/]ding-dong\.wav$/);
  });

  it("reports an unavailable player when the sound file is missing", async () => {
    mocks.existsSync.mockReturnValue(false);

    await expect(createNotificationHost().playSound({ soundId: "chime", volume: 1 })).resolves.toEqual({
      played: false,
      reason: "sound-player-unavailable",
    });
    expect(mocks.runCommand).not.toHaveBeenCalled();
  });
});

describe("buildSoundCommands", () => {
  it("clamps volume per platform player", () => {
    expect(buildSoundCommands("darwin", "/a.wav", 0.704)).toEqual([["afplay", "-v", "0.7", "/a.wav"]]);
    expect(buildSoundCommands("darwin", "/a.wav", 3)).toEqual([["afplay", "-v", "1", "/a.wav"]]);
    expect(buildSoundCommands("linux", "/a.wav", 0.5)).toEqual([
      ["paplay", "--volume=32768", "/a.wav"],
      ["aplay", "/a.wav"],
    ]);
    expect(buildSoundCommands("freebsd", "/a.wav", 1)).toEqual([]);
  });
});
