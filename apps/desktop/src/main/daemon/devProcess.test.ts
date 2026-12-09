import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveCli: vi.fn(() => ({ executablePath: "yishan", prefixArgs: [] })),
  spawn: vi.fn(),
}));

vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
vi.mock("./cli", () => ({ resolveCli: mocks.resolveCli }));
vi.mock("./endpoint", () => ({ cliEnv: () => ({ YISHAN_HOME: "/test-home/.yishan-dev" }) }));

import { DevDaemon } from "./devProcess";

type MockChild = EventEmitter & {
  pid?: number;
  exitCode: number | null;
  killed: boolean;
  kill: ReturnType<typeof vi.fn>;
  signalCode: NodeJS.Signals | null;
};

function createChild(emitExitOnKill = true): MockChild {
  const child = new EventEmitter() as MockChild;
  child.killed = false;
  child.exitCode = null;
  child.signalCode = null;
  child.kill = vi.fn((signal?: NodeJS.Signals) => {
    child.killed = true;
    if (emitExitOnKill || signal === "SIGKILL") {
      child.signalCode = signal ?? null;
      child.emit("exit", null, signal ?? null);
    }
    return true;
  });
  return child;
}

function asChildProcess(child: MockChild): ChildProcess {
  return child as unknown as ChildProcess;
}

afterEach(() => {
  mocks.spawn.mockReset();
  mocks.resolveCli.mockClear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("DevDaemon", () => {
  it("keeps an owned child when its health check succeeds", async () => {
    const child = createChild();
    const lifecycleEvents: string[] = [];
    mocks.spawn.mockImplementation(() => {
      lifecycleEvents.push("spawn");
      return asChildProcess(child);
    });
    const waitForHealthy = vi.fn().mockResolvedValue(undefined);
    const stopCliDaemon = vi.fn().mockImplementation(async () => {
      lifecycleEvents.push("stop-cli-daemon");
    });
    const daemonProcess = new DevDaemon();

    await daemonProcess.start(waitForHealthy, stopCliDaemon);
    await daemonProcess.start(waitForHealthy, stopCliDaemon);

    expect(mocks.spawn).toHaveBeenCalledOnce();
    expect(waitForHealthy).toHaveBeenCalledTimes(2);
    expect(stopCliDaemon).toHaveBeenCalledOnce();
    expect(lifecycleEvents).toEqual(["stop-cli-daemon", "spawn"]);
  });

  it("stops an unhealthy owned child before starting a replacement", async () => {
    const unhealthyChild = createChild();
    const replacementChild = createChild();
    mocks.spawn
      .mockReturnValueOnce(asChildProcess(unhealthyChild))
      .mockReturnValueOnce(asChildProcess(replacementChild));
    const waitForHealthy = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    const stopCliDaemon = vi.fn().mockResolvedValue(undefined);
    const daemonProcess = new DevDaemon();

    await daemonProcess.start(waitForHealthy, stopCliDaemon);
    await daemonProcess.start(waitForHealthy, stopCliDaemon);

    expect(unhealthyChild.kill).toHaveBeenCalledWith(process.platform === "win32" ? undefined : "SIGTERM");
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
    expect(stopCliDaemon).toHaveBeenCalledTimes(2);
  });

  it("force-kills a child that does not exit after termination", async () => {
    vi.useFakeTimers();
    const child = createChild(false);
    mocks.spawn.mockReturnValue(asChildProcess(child));
    const daemonProcess = new DevDaemon();
    await daemonProcess.start(
      async () => undefined,
      async () => undefined,
    );

    const stopTask = daemonProcess.stop();
    await vi.advanceTimersByTimeAsync(5_000);
    await stopTask;

    expect(child.kill).toHaveBeenNthCalledWith(1, process.platform === "win32" ? undefined : "SIGTERM");
    expect(child.kill).toHaveBeenNthCalledWith(2, process.platform === "win32" ? undefined : "SIGKILL");
  });

  describe.skipIf(process.platform === "win32")("process group", () => {
    /** Fakes `process.kill` for one group whose members stay alive for `aliveProbes` probes. */
    function mockGroup(pid: number, aliveProbes: number) {
      let probes = 0;
      return vi.spyOn(process, "kill").mockImplementation((target, signal) => {
        if (target !== -pid) throw new Error(`unexpected kill target ${target}`);
        if (signal === 0 && ++probes > aliveProbes) throw Object.assign(new Error("ESRCH"), { code: "ESRCH" });
        return true;
      });
    }

    async function startGroupChild(pid: number) {
      const child = createChild();
      child.pid = pid;
      mocks.spawn.mockReturnValue(asChildProcess(child));
      const daemonProcess = new DevDaemon();
      await daemonProcess.start(
        async () => undefined,
        async () => undefined,
      );
      return { child, daemonProcess };
    }

    it("runs the daemon in its own process group and stops the whole group", async () => {
      const { child, daemonProcess } = await startGroupChild(4242);
      const kill = mockGroup(4242, 1);
      const exitListeners = process.listenerCount("exit");

      await daemonProcess.stop();

      expect(mocks.spawn.mock.calls[0]?.[2]).toMatchObject({ detached: true });
      expect(kill).toHaveBeenCalledWith(-4242, "SIGTERM");
      expect(kill).not.toHaveBeenCalledWith(-4242, "SIGKILL");
      expect(child.kill).not.toHaveBeenCalled();
      expect(process.listenerCount("exit")).toBe(exitListeners - 1);
    });

    it("stops a group that outlives its go run parent", async () => {
      const { child, daemonProcess } = await startGroupChild(4243);
      child.exitCode = 0;
      const kill = mockGroup(4243, 1);

      await daemonProcess.stop();

      expect(kill).toHaveBeenCalledWith(-4243, "SIGTERM");
    });

    it("force-kills a group that does not exit after termination", async () => {
      vi.useFakeTimers();
      const { daemonProcess } = await startGroupChild(4244);
      const kill = mockGroup(4244, Number.POSITIVE_INFINITY);

      const stopTask = daemonProcess.stop();
      await vi.advanceTimersByTimeAsync(6_100);
      await stopTask;

      expect(kill).toHaveBeenCalledWith(-4244, "SIGTERM");
      expect(kill).toHaveBeenCalledWith(-4244, "SIGKILL");
    });
  });
});
