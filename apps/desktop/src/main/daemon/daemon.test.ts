import { afterEach, describe, expect, it, vi } from "vitest";
import { Daemon } from "./daemon";
import type { DevDaemon } from "./devProcess";

const originalDaemonHealthUrl = process.env.YISHAN_DAEMON_HEALTH_URL;
const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  process.env.YISHAN_DAEMON_HEALTH_URL = originalDaemonHealthUrl;
  process.env.NODE_ENV = originalNodeEnv;
});

const upgraded = async () => ({ layout: 1 });

describe("Daemon", () => {
  it("starts the daemon service through CLI", async () => {
    const run = vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("offline"));
    const manager = new Daemon({ readMarker: upgraded, run, fetch });

    await expect(manager.ensureStarted()).rejects.toThrow("Daemon did not become healthy after start");

    expect(run).toHaveBeenCalledWith(["daemon", "start"]);
  });

  it("upgrades a home without the marker before it starts the daemon", async () => {
    const run = vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{}"));
    const readMarker = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ layout: 1, problems: ["MEMORY.md"] });
    const onStart = vi.fn();
    const onFinish = vi.fn();
    const manager = new Daemon({ run, fetch, readMarker, upgrade: { onStart, onFinish } });

    await manager.ensureStarted();

    expect(run).toHaveBeenNthCalledWith(1, ["upgrade"], { timeoutMs: 600_000 });
    expect(onStart).toHaveBeenCalledOnce();
    expect(onFinish).toHaveBeenCalledWith({ layout: 1, problems: ["MEMORY.md"] });
  });

  it("does not start the daemon when the upgrade fails", async () => {
    const run = vi.fn().mockResolvedValue({ exitCode: 1, stdout: "", stderr: "the backup is in backups/0.27-x" });
    const onFinish = vi.fn();
    const manager = new Daemon({ run, readMarker: async () => null, upgrade: { onFinish } });

    await expect(manager.ensureStarted()).rejects.toThrow("Failed to upgrade the Yishan home: the backup is in");

    expect(run).toHaveBeenCalledOnce();
    expect(onFinish).toHaveBeenCalledWith(null);
  });

  it("stops the CLI daemon before starting a dev foreground child", async () => {
    process.env.NODE_ENV = "development";
    const run = vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    const start = vi.fn(async (_waitForHealthy: () => Promise<void>, stopCliDaemon: () => Promise<void>) => {
      await stopCliDaemon();
    });
    const devProcess = { start, stop: vi.fn() } as unknown as DevDaemon;
    const manager = new Daemon({ readMarker: upgraded, run, devProcess, preferCli: false });

    await manager.ensureStarted();

    expect(run).toHaveBeenCalledWith(["daemon", "stop"]);
    expect(start).toHaveBeenCalledOnce();
  });

  it("throws when daemon start exits non-zero", async () => {
    const run = vi.fn().mockResolvedValue({
      exitCode: 1,
      stdout: "",
      stderr: "start failed",
    });
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("offline"));
    const manager = new Daemon({ readMarker: upgraded, run, fetch });

    await expect(manager.ensureStarted()).rejects.toThrow("Failed to start daemon");
  });

  it("treats daemon-not-running stop failures as no-op", async () => {
    const run = vi.fn().mockResolvedValue({
      exitCode: 6,
      stdout: "",
      stderr: "",
    });
    const logger = { warn: vi.fn(), log: vi.fn() };
    const manager = new Daemon({ readMarker: upgraded, run, logger });

    await manager.stop();

    expect(run).toHaveBeenCalledWith(["daemon", "stop"]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("logs one warning when daemon stop fails unexpectedly", async () => {
    const run = vi.fn().mockResolvedValue({
      exitCode: 1,
      stdout: "",
      stderr: "permission denied",
    });
    const logger = { warn: vi.fn(), log: vi.fn() };
    const manager = new Daemon({ readMarker: upgraded, run, logger });

    await manager.stop();

    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("recovers daemon info without forcing restart when health checks succeed during recovery", async () => {
    process.env.YISHAN_DAEMON_HEALTH_URL = "http://127.0.0.1:65000/healthz";

    const run = vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error("missing daemon state"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ version: "1.2.3", daemonId: "daemon-1" }),
      } as Response);
    const logger = { warn: vi.fn(), log: vi.fn() };
    const manager = new Daemon({ readMarker: upgraded, run, fetch, logger });

    await expect(manager.getInfo()).resolves.toEqual({
      version: "1.2.3",
      daemonId: "daemon-1",
      wsUrl: "ws://127.0.0.1:65000/ws",
    });

    expect(run).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("logs and throws when daemon info still cannot be loaded after recovery", async () => {
    process.env.YISHAN_DAEMON_HEALTH_URL = "http://127.0.0.1:65000/healthz";

    const run = vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error("missing daemon state"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockRejectedValueOnce(new Error("still offline"));
    const logger = { warn: vi.fn(), log: vi.fn() };
    const manager = new Daemon({ readMarker: upgraded, run, fetch, logger });

    await expect(manager.getInfo()).rejects.toThrow("Failed to load daemon info: still offline");
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("after recovery"));
  });
});
