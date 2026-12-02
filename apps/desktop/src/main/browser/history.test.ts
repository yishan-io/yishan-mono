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
let profileDir: string;

function writeCredential(userId?: string): void {
  mkdirSync(profileDir, { recursive: true });
  const lines = ["api_base_url: https://api.example.com", "api_token: tok"];
  if (userId) {
    lines.push(`user_id: ${userId}`);
  }

  writeFileSync(join(profileDir, "credential.yaml"), `${lines.join("\n")}\n`);
}

function entry(url: string, visitedAt = "2026-01-01T00:00:00Z"): BrowserHistoryEntry {
  return { url, title: `title-${url}`, visitedAt };
}

function accountDir(userId: string): string {
  return join(profileDir, "accounts", userId);
}

function readLines(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

describe("browserHistory account scoping", () => {
  beforeEach(() => {
    homeDir = mkdtempSync(join(tmpdir(), "browser-history-home-"));
    vi.mocked(homedir).mockReturnValue(homeDir);
    process.env.YISHAN_PROFILE = "account-test";
    profileDir = join(homeDir, ".yishan", "profiles", "account-test");
  });

  afterEach(() => {
    process.env.YISHAN_PROFILE = undefined;
    rmSync(homeDir, { recursive: true, force: true });
  });

  it("appends to the account data dir when user_id is known", async () => {
    writeCredential("user_123");

    await appendHistory(entry("https://a.example.com/page"));

    const target = join(accountDir("user_123"), HISTORY_FILE);
    expect(existsSync(target)).toBe(true);
    expect(readLines(target)).toContain(JSON.stringify(entry("https://a.example.com/page")));
    expect(existsSync(join(profileDir, HISTORY_FILE))).toBe(false);

    const groups = await loadHistory();
    expect(groups.some((group) => group.host === "a.example.com")).toBe(true);
  });

  it("falls back to the profile dir when user_id is unknown", async () => {
    writeCredential();

    await appendHistory(entry("https://b.example.com/"));

    const target = join(profileDir, HISTORY_FILE);
    expect(existsSync(target)).toBe(true);
    expect(readLines(target)).toContain(JSON.stringify(entry("https://b.example.com/")));
    expect(existsSync(join(accountDir("user_123"), HISTORY_FILE))).toBe(false);
  });

  it("handles a quoted user_id in credential.yaml", async () => {
    mkdirSync(profileDir, { recursive: true });
    writeFileSync(join(profileDir, "credential.yaml"), 'user_id: "user_quoted"\n');

    await appendHistory(entry("https://c.example.com/"));

    expect(existsSync(join(accountDir("user_quoted"), HISTORY_FILE))).toBe(true);
  });

  it("does not leak history across accounts", async () => {
    writeCredential("user_A");
    await appendHistory(entry("https://a-account.example.com/"));

    writeCredential("user_B");
    await appendHistory(entry("https://b-account.example.com/"));

    const groups = await loadHistory();
    expect(groups.some((group) => group.host === "a-account.example.com")).toBe(false);
    expect(groups.some((group) => group.host === "b-account.example.com")).toBe(true);

    const accountAFile = join(accountDir("user_A"), HISTORY_FILE);
    expect(readLines(accountAFile)).toContain(JSON.stringify(entry("https://a-account.example.com/")));
    expect(readLines(accountAFile)).not.toContain(JSON.stringify(entry("https://b-account.example.com/")));
  });

  it("flush resolves the account-scoped path without error", async () => {
    writeCredential("user_123");
    await appendHistory(entry("https://flush.example.com/"));

    await expect(pruneHistory()).resolves.toBeUndefined();
    expect(existsSync(join(accountDir("user_123"), HISTORY_FILE))).toBe(true);
  });
});
