import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  homedir: vi.fn<() => string>(),
  isDevMode: vi.fn<() => boolean>(),
  readFile: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile }));
vi.mock("node:os", () => ({ homedir: mocks.homedir }));
vi.mock("../os/env", () => ({ isDevMode: mocks.isDevMode }));

import {
  accountLogPath,
  cliEnv,
  healthUrl,
  homePath,
  idFilePath,
  readActiveUserId,
  readDaemonId,
  stateFilePath,
  systemLogPath,
  webSocketUrl,
  webSocketUrlFromHealthUrl,
  yishanHome,
} from "./endpoint";

const daemonEnvironmentKeys = ["YISHAN_DAEMON_HEALTH_URL", "YISHAN_DAEMON_WS_URL", "YISHAN_HOME"] as const;
const originalDaemonEnvironment = new Map(daemonEnvironmentKeys.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of daemonEnvironmentKeys) delete process.env[key];
  mocks.homedir.mockReset().mockReturnValue("/test-home");
  mocks.isDevMode.mockReset().mockReturnValue(false);
  mocks.readFile.mockReset();
});

afterEach(() => {
  for (const key of daemonEnvironmentKeys) {
    const originalValue = originalDaemonEnvironment.get(key);
    if (originalValue === undefined) delete process.env[key];
    else process.env[key] = originalValue;
  }
});

describe("daemon endpoint resolution", () => {
  it("uses ~/.yishan, an absolute YISHAN_HOME, or ~/.yishan-dev in development mode", () => {
    expect(yishanHome()).toBe(resolve("/test-home", ".yishan"));

    process.env.YISHAN_HOME = "  /custom/yishan  ";
    expect(yishanHome()).toBe(resolve("/custom/yishan"));

    process.env.YISHAN_HOME = "relative/yishan";
    expect(yishanHome()).toBe(resolve("/test-home", ".yishan"));

    process.env.YISHAN_HOME = "/custom/yishan";
    mocks.isDevMode.mockReturnValue(true);
    expect(yishanHome()).toBe(resolve("/test-home", ".yishan-dev"));
  });

  it("passes the development home to CLI processes and leaves release builds to inherit", () => {
    expect(cliEnv()).toBe(process.env);

    mocks.isDevMode.mockReturnValue(true);
    expect(cliEnv().YISHAN_HOME).toBe(resolve("/test-home", ".yishan-dev"));
  });

  it("resolves state, id, and log paths in the Yishan home", () => {
    process.env.YISHAN_HOME = "/custom/yishan";
    const homeDir = resolve("/custom/yishan");

    expect(homePath()).toBe(homeDir);
    expect(stateFilePath()).toBe(resolve(homeDir, "daemon.state.json"));
    expect(idFilePath()).toBe(resolve(homeDir, "daemon.id"));
    expect(systemLogPath()).toBe(resolve(homeDir, "logs", "system.log"));
  });

  it("resolves account log paths only for a safe active account id", async () => {
    mocks.readFile.mockResolvedValueOnce("user_id: user_123\napi_token: secret\n");

    await expect(readActiveUserId()).resolves.toBe("user_123");
    expect(accountLogPath("user_123")).toBe(resolve("/test-home/.yishan/accounts/user_123/logs/runtime.log"));

    mocks.readFile.mockResolvedValueOnce("user_id: ../../other-account\n");
    await expect(readActiveUserId()).resolves.toBeNull();
    expect(accountLogPath("../other-account")).toBeNull();
  });

  it("prefers the explicit health URL over the WebSocket URL", async () => {
    process.env.YISHAN_DAEMON_HEALTH_URL = "  https://health.example.test/healthz  ";
    process.env.YISHAN_DAEMON_WS_URL = "ws://socket.example.test/ws";

    await expect(healthUrl()).resolves.toBe("https://health.example.test/healthz");
  });

  it("maps an explicit WebSocket URL to the corresponding health URL", async () => {
    process.env.YISHAN_DAEMON_WS_URL = "wss://relay.example.test/ws";

    await expect(healthUrl()).resolves.toBe("https://relay.example.test/healthz");
  });

  it("ignores inherited endpoint overrides in development mode", async () => {
    mocks.isDevMode.mockReturnValue(true);
    mocks.readFile.mockResolvedValue(JSON.stringify({ host: "127.0.0.1", port: 65000 }));
    process.env.YISHAN_HOME = "/custom/yishan";
    process.env.YISHAN_DAEMON_HEALTH_URL = "http://127.0.0.1:59066/healthz";
    process.env.YISHAN_DAEMON_WS_URL = "ws://127.0.0.1:59066/ws";

    await expect(healthUrl()).resolves.toBe("http://127.0.0.1:65000/healthz");
    await expect(webSocketUrl()).resolves.toBe("ws://127.0.0.1:65000/ws");
    expect(mocks.readFile).toHaveBeenCalledWith(resolve("/test-home/.yishan-dev/daemon.state.json"), "utf8");
  });

  it("prefers the explicit WebSocket URL over the health URL", async () => {
    process.env.YISHAN_DAEMON_HEALTH_URL = "https://health.example.test/healthz";
    process.env.YISHAN_DAEMON_WS_URL = "  wss://socket.example.test/ws  ";

    await expect(webSocketUrl()).resolves.toBe("wss://socket.example.test/ws");
  });

  it("maps a relay health URL to its WebSocket URL", () => {
    expect(webSocketUrlFromHealthUrl("https://relay.example.test/healthz")).toBe("wss://relay.example.test/ws");
    expect(webSocketUrlFromHealthUrl("http://relay.example.test/healthz")).toBe("ws://relay.example.test/ws");
  });

  it("falls back to persisted state when an environment endpoint is invalid", async () => {
    mocks.readFile.mockResolvedValue(JSON.stringify({ host: " 127.0.0.1 ", port: 65000 }));
    process.env.YISHAN_DAEMON_WS_URL = "not a url";

    await expect(healthUrl()).resolves.toBe("http://127.0.0.1:65000/healthz");

    process.env.YISHAN_DAEMON_WS_URL = "";
    process.env.YISHAN_DAEMON_HEALTH_URL = "not a url";

    await expect(webSocketUrl()).resolves.toBe("ws://127.0.0.1:65000/ws");
    expect(mocks.readFile).toHaveBeenCalledTimes(2);
  });

  it("returns the trimmed persisted daemon id and an empty value when it cannot be read", async () => {
    mocks.readFile.mockResolvedValueOnce(" daemon-123 \n").mockRejectedValueOnce(new Error("missing"));

    await expect(readDaemonId()).resolves.toBe("daemon-123");
    await expect(readDaemonId()).resolves.toBe("");
  });
});
