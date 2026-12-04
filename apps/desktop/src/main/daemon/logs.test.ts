import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readFile: vi.fn(),
  readActiveUserId: vi.fn(),
  accountLogPath: vi.fn(),
  systemLogPath: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile }));
vi.mock("./endpoint", () => ({
  readActiveUserId: mocks.readActiveUserId,
  accountLogPath: mocks.accountLogPath,
  systemLogPath: mocks.systemLogPath,
}));

import { readDaemonLog } from "./logs";

describe("readDaemonLog", () => {
  beforeEach(() => {
    mocks.readFile.mockReset();
    mocks.readActiveUserId.mockReset();
    mocks.accountLogPath.mockReset();
    mocks.systemLogPath.mockReset().mockReturnValue("/yishan-home/logs/system.log");
  });

  it("reads the system log from the Yishan home log path", async () => {
    mocks.readFile.mockResolvedValue("system log");

    await expect(readDaemonLog("system")).resolves.toEqual({ ok: true, content: "system log" });
    expect(mocks.readFile).toHaveBeenCalledWith("/yishan-home/logs/system.log", "utf8");
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });

  it("reads a missing system log as empty", async () => {
    mocks.readFile.mockRejectedValueOnce({ code: "ENOENT" });

    await expect(readDaemonLog("system")).resolves.toEqual({ ok: true, content: "" });
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });

  it("reports when no active account is available without reading a log", async () => {
    mocks.readActiveUserId.mockResolvedValue(null);

    await expect(readDaemonLog("account")).resolves.toEqual({
      ok: false,
      error: "No active account is available for account logs.",
    });
    expect(mocks.readFile).not.toHaveBeenCalled();
  });
});
