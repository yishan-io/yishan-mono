import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readFile: vi.fn(),
  daemonLogPath: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile }));
vi.mock("./endpoint", () => ({ daemonLogPath: mocks.daemonLogPath }));

import { readDaemonLog } from "./logs";

describe("readDaemonLog", () => {
  beforeEach(() => {
    mocks.readFile.mockReset();
    mocks.daemonLogPath.mockReset().mockReturnValue("/yishan-home/logs/daemon.log");
  });

  it("reads the daemon log from the Yishan home log path", async () => {
    mocks.readFile.mockResolvedValue("daemon log");

    await expect(readDaemonLog()).resolves.toEqual({ ok: true, content: "daemon log" });
    expect(mocks.readFile).toHaveBeenCalledWith("/yishan-home/logs/daemon.log", "utf8");
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });

  it("reads a missing daemon log as empty", async () => {
    mocks.readFile.mockRejectedValueOnce({ code: "ENOENT" });

    await expect(readDaemonLog()).resolves.toEqual({ ok: true, content: "" });
  });

  it("reports other read errors", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("permission denied"));

    await expect(readDaemonLog()).resolves.toEqual({ ok: false, error: "permission denied" });
  });
});
