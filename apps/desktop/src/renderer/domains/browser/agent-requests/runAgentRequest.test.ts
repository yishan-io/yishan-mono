import type { BrowserAgentRequest } from "@shared/contracts/browserAgent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { runAgentRequest } from "./runAgentRequest";

const mocks = vi.hoisted(() => ({
  webviews: new Map<string, Electron.WebviewTag>(),
  shown: new Set<string>(),
  devtools: {
    console: vi.fn(),
    network: vi.fn(),
    responseBody: vi.fn(),
    snapshot: vi.fn(),
    screenshot: vi.fn(),
    evaluate: vi.fn(),
    click: vi.fn(),
    type: vi.fn(),
  },
  waitForLoad: vi.fn(),
  waitForAttachedWebview: vi.fn(),
}));

vi.mock("../runtime/webviewRegistry", () => ({
  getWebview: (tabId: string) => mocks.webviews.get(tabId),
  isWebviewShown: (tabId: string) => mocks.shown.has(tabId),
}));
vi.mock("@renderer/transport/host/bridge", () => ({ getDesktopHostBridge: () => ({ devtools: mocks.devtools }) }));
vi.mock("./pageLoad", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pageLoad")>()),
  waitForLoad: mocks.waitForLoad,
  waitForAttachedWebview: mocks.waitForAttachedWebview,
}));

const initial = browserSessionStore.getState();

function webview(id: number, url: string): Electron.WebviewTag {
  return { getWebContentsId: () => id, getURL: () => url, reload: vi.fn() } as unknown as Electron.WebviewTag;
}

function addTab(id: string, url: string, attachedAs?: number) {
  browserSessionStore.setState((state) => ({
    sessions: { ...state.sessions, [id]: { id, workspaceId: "ws", url, title: id, shouldSelect: false } },
  }));
  if (attachedAs !== undefined) mocks.webviews.set(id, webview(attachedAs, url));
}

const request = (op: BrowserAgentRequest["op"], args: unknown = {}, tabId?: string): BrowserAgentRequest => ({
  requestId: "r",
  workspaceId: "ws",
  tabId,
  op,
  args,
});

beforeEach(() => {
  mocks.devtools.console.mockResolvedValue({ entries: [], omitted: 2, load: { index: 1, url: "" } });
  mocks.devtools.network.mockResolvedValue({ requests: [], omitted: 1, load: { index: 1, url: "" } });
  mocks.waitForLoad.mockResolvedValue({ loading: false });
});
afterEach(() => {
  browserSessionStore.setState(initial, true);
  mocks.webviews.clear();
  mocks.shown.clear();
  vi.clearAllMocks();
});

describe("runAgentRequest", () => {
  it("lists the workspace's tabs with their live address", async () => {
    addTab("a", "http://localhost:3000/", 7);
    mocks.shown.add("a");

    expect(await runAgentRequest(request("list"))).toEqual({
      tabs: [{ tabId: "a", url: "http://localhost:3000/", title: "a", shown: true }],
    });
  });

  it("reads the page of the tab shown last through its guest id", async () => {
    addTab("a", "http://a/", 7);
    addTab("b", "http://b/", 8);
    browserSessionStore.getState().markShown("a");
    mocks.devtools.snapshot.mockResolvedValue({
      url: "http://a/",
      title: "A",
      text: "- RootWebArea",
      truncated: false,
    });

    const result = await runAgentRequest(request("snapshot", { selector: "main" }));

    expect(mocks.devtools.snapshot).toHaveBeenCalledWith({ selector: "main", webContentsId: 7 });
    expect(result).toMatchObject({ tabId: "a", text: "- RootWebArea" });
  });

  it("refuses to read a tab that has not opened a page", async () => {
    addTab("blank", "");
    await expect(runAgentRequest(request("console"))).rejects.toThrow("has not opened a page yet");
  });

  it("reloads a tab already at the address, shows it and counts the load's errors", async () => {
    addTab("a", "http://localhost:3000/", 7);

    const result = await runAgentRequest(request("open", { url: "localhost:3000" }));

    expect(browserSessionStore.getState().sessions.a).toMatchObject({
      navigateTo: "http://localhost:3000",
      shouldSelect: true,
    });
    expect(result).toEqual({
      tabId: "a",
      url: "http://localhost:3000/",
      title: "a",
      shown: false,
      loading: false,
      consoleErrors: 2,
      failedRequests: 1,
    });
    expect(mocks.devtools.console).toHaveBeenCalledWith({ webContentsId: 7, levels: ["error"], limit: 0 });
  });

  it("opens a new tab when none fits and waits for its page to attach and load", async () => {
    mocks.waitForAttachedWebview.mockImplementation(async (tabId: string) => {
      mocks.webviews.set(tabId, webview(9, "https://docs.example/"));
      return mocks.webviews.get(tabId);
    });
    mocks.waitForLoad.mockResolvedValue({ loading: false, loadError: "ERR_NAME_NOT_RESOLVED: https://docs.example/" });

    const result = await runAgentRequest(request("open", { url: "https://docs.example" }));

    const [session] = Object.values(browserSessionStore.getState().sessions);
    expect(session).toMatchObject({ workspaceId: "ws", url: "https://docs.example", shouldSelect: true });
    expect(result).toMatchObject({ tabId: session?.id, loadError: "ERR_NAME_NOT_RESOLVED: https://docs.example/" });
  });

  it("shows a hidden tab before capturing it and refuses when it stays hidden", async () => {
    vi.useFakeTimers();
    addTab("a", "http://a/", 7);
    mocks.devtools.screenshot.mockResolvedValue({ data: "png", mimeType: "image/png", width: 1, height: 1 });

    const hidden = runAgentRequest(request("screenshot", {}, "a"));
    const settled = expect(hidden).rejects.toThrow("not on screen");
    await vi.advanceTimersByTimeAsync(400);
    await settled;
    expect(browserSessionStore.getState().sessions.a?.shouldSelect).toBe(true);

    mocks.shown.add("a");
    await expect(runAgentRequest(request("screenshot", { fullPage: true }, "a"))).resolves.toMatchObject({
      tabId: "a",
      data: "png",
    });
    expect(mocks.devtools.screenshot).toHaveBeenCalledWith({ fullPage: true, webContentsId: 7 });
    vi.useRealTimers();
  });

  it("runs a script on the tab without showing it", async () => {
    addTab("a", "http://localhost:3000/", 7);
    mocks.devtools.evaluate.mockResolvedValue({ value: "2", type: "number", truncated: false });

    expect(await runAgentRequest(request("evaluate", { expression: "1 + 1" }, "a"))).toEqual({
      tabId: "a",
      value: "2",
      type: "number",
      truncated: false,
    });
    expect(mocks.devtools.evaluate).toHaveBeenCalledWith({ expression: "1 + 1", webContentsId: 7 });
    expect(browserSessionStore.getState().sessions.a?.shouldSelect).toBe(false);
  });

  it("clicks and types on the shown tab, waiting briefly for a load the action starts", async () => {
    addTab("a", "http://localhost:3000/", 7);
    mocks.shown.add("a");
    mocks.devtools.click.mockResolvedValue({ url: "http://localhost:3000/", title: "a" });
    mocks.devtools.type.mockResolvedValue({ url: "http://localhost:3000/", title: "a" });

    expect(await runAgentRequest(request("click", { ref: 12 }, "a"))).toMatchObject({ tabId: "a", consoleErrors: 2 });
    await runAgentRequest(request("type", { ref: 12, text: "hi", submit: true }, "a"));

    expect(mocks.devtools.click).toHaveBeenCalledWith({ ref: 12, webContentsId: 7 });
    expect(mocks.devtools.type).toHaveBeenCalledWith({ ref: 12, text: "hi", submit: true, webContentsId: 7 });
    expect(mocks.waitForLoad).toHaveBeenCalledWith(expect.anything(), 20_000, 500);
  });

  it("passes on the main process's refusal of a page that is not a local one", async () => {
    addTab("a", "https://github.com/", 7);
    mocks.shown.add("a");
    mocks.devtools.click.mockRejectedValue(new Error("Agents may run scripts, click and type only on local pages"));

    await expect(runAgentRequest(request("click", { ref: 1 }, "a"))).rejects.toThrow("only on local pages");
  });

  it("rejects an unknown op", async () => {
    await expect(runAgentRequest(request("bogus" as never))).rejects.toThrow("Unknown browser request");
  });
});
