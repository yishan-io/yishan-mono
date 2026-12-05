import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserHistoryEntry } from "../../shared/contracts/desktopBridge/browser";
import { appendHistory, loadHistory, pruneHistory } from "./history";

vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();
  return {
    ...actual,
    homedir: vi.fn(),
  };
});

vi.mock("../os/env", () => ({
  isDevMode: () => false,
}));

const HISTORY_FILE = "browser-history.jsonl";

let homeDir: string;
let yishanHomeDir: string;

function entry(url: string, visitedAt = "2026-01-01T00:00:00Z"): BrowserHistoryEntry {
  return { url, title: `title-${url}`, visitedAt };
}

function readLines(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

describe("browserHistory", () => {
  beforeEach(() => {
    homeDir = mkdtempSync(join(tmpdir(), "browser-history-home-"));
    vi.mocked(homedir).mockReturnValue(homeDir);
    yishanHomeDir = join(homeDir, ".yishan");
    vi.stubEnv("YISHAN_HOME", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(homeDir, { recursive: true, force: true });
  });

  it("appends to the local data dir and reads it back", async () => {
    await appendHistory(entry("https://a.example.com/page"));

    const target = join(yishanHomeDir, "data", HISTORY_FILE);
    expect(readLines(target)).toContain(JSON.stringify(entry("https://a.example.com/page")));

    const groups = await loadHistory();
    expect(groups.some((group) => group.host === "a.example.com")).toBe(true);
  });

  it("does not depend on the cloud account", async () => {
    mkdirSync(join(yishanHomeDir, "cloud"), { recursive: true });
    writeFileSync(join(yishanHomeDir, "cloud", "credential.yaml"), "user_id: user_123\n");

    await appendHistory(entry("https://b.example.com/"));

    expect(existsSync(join(yishanHomeDir, "data", HISTORY_FILE))).toBe(true);
    expect(existsSync(join(yishanHomeDir, "accounts"))).toBe(false);
  });

  it("prunes without error", async () => {
    await appendHistory(entry("https://flush.example.com/"));

    await expect(pruneHistory()).resolves.toBeUndefined();
    expect(existsSync(join(yishanHomeDir, "data", HISTORY_FILE))).toBe(true);
  });
});
