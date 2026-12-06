import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { PageDevtools } from "./pageDevtools";
import { type PageContents, PageSession } from "./pageSession";

type Responder = (params: Record<string, unknown> | undefined) => unknown;

/** A debugger that answers commands from `responses` and emits events like Electron's. */
function fakePage(responses: Record<string, Responder> = {}) {
  const emitter = new EventEmitter();
  let attached = false;
  const commands: [string, unknown][] = [];
  const debuggerApi = {
    attach: vi.fn(() => {
      attached = true;
    }),
    isAttached: () => attached,
    sendCommand: vi.fn(async (method: string, params?: object) => {
      commands.push([method, params]);
      const responder = responses[method];
      return responder ? responder(params as Record<string, unknown>) : {};
    }),
    on: (event: string, listener: (...args: never[]) => void) =>
      emitter.on(event, listener as (...args: unknown[]) => void),
  };
  const contents: PageContents = { debugger: debuggerApi, getURL: () => "http://x/", getTitle: () => "X" };
  return {
    contents,
    commands,
    debuggerApi,
    emit: (method: string, params: unknown) => emitter.emit("message", {}, method, params),
    detach: () => {
      attached = false;
      emitter.emit("detach", {}, "target closed");
    },
  };
}

const frameTree = () => ({ frameTree: { frame: { id: "main", url: "http://x/", loaderId: "L1" } } });
const scaleDown = vi.fn((data: string) => ({ data: `scaled:${data}`, width: 10, height: 5 }));

function consoleCall(page: ReturnType<typeof fakePage>, text: string) {
  page.emit("Runtime.consoleAPICalled", { type: "error", args: [{ type: "string", value: text }], timestamp: 1 });
}

describe("PageSession", () => {
  it("learns the current load before enabling the domains that replay old messages", async () => {
    const page = fakePage({ "Page.getFrameTree": frameTree });
    const session = new PageSession(page.contents, scaleDown);
    await session.attach();

    expect(page.debuggerApi.attach).toHaveBeenCalledWith("1.3");
    expect(page.commands.map(([method]) => method)).toEqual([
      "Page.enable",
      "Page.getFrameTree",
      "Runtime.enable",
      "Log.enable",
      "Network.enable",
    ]);
    expect((await session.console({ webContentsId: 1 })).load).toEqual({ index: 1, url: "http://x/" });
  });

  it("numbers loads by main-frame document requests, so a new page starts empty", async () => {
    const page = fakePage({ "Page.getFrameTree": frameTree });
    const session = new PageSession(page.contents, scaleDown);
    await session.attach();
    consoleCall(page, "first page");
    // A subframe and a same-load redirect do not start a load.
    page.emit("Page.frameNavigated", { frame: { id: "sub", parentId: "main", url: "http://ad/", loaderId: "S" } });
    page.emit("Network.requestWillBeSent", {
      requestId: "L2",
      loaderId: "L2",
      frameId: "main",
      type: "Document",
      request: { url: "http://x/next" },
    });
    page.emit("Page.frameNavigated", { frame: { id: "main", url: "http://x/next2", loaderId: "L2" } });
    consoleCall(page, "second page");

    const result = await session.console({ webContentsId: 1 });
    expect(result.load).toEqual({ index: 2, url: "http://x/next2" });
    expect(result.entries.map((entry) => entry.text)).toEqual(["second page"]);
    const network = await session.network({ webContentsId: 1, failedOnly: false });
    expect(network.requests).toMatchObject([{ id: "L2", load: 2 }]);
  });

  it("attaches again after a detach", async () => {
    const page = fakePage({ "Page.getFrameTree": frameTree });
    const session = new PageSession(page.contents, scaleDown);
    await session.attach();
    page.detach();
    await session.console({ webContentsId: 1 });

    expect(page.debuggerApi.attach).toHaveBeenCalledTimes(2);
  });

  it("lets a failed attach be retried", async () => {
    const page = fakePage({ "Page.getFrameTree": frameTree });
    page.debuggerApi.attach.mockImplementationOnce(() => {
      throw new Error("Another debugger is attached");
    });
    const session = new PageSession(page.contents, scaleDown);

    await expect(session.attach()).rejects.toThrow("Another debugger is attached");
    await expect(session.attach()).resolves.toBeUndefined();
  });

  it("returns a recorded response body, cut to the limit", async () => {
    const page = fakePage({
      "Page.getFrameTree": frameTree,
      "Network.getResponseBody": () => ({ body: "0123456789", base64Encoded: false }),
    });
    const session = new PageSession(page.contents, scaleDown);
    await session.attach();
    page.emit("Network.requestWillBeSent", { requestId: "r1", request: { url: "http://x/api" } });

    expect(await session.responseBody({ webContentsId: 1, requestId: "r1", maxLength: 4 })).toEqual({
      body: "0123",
      base64Encoded: false,
      truncated: true,
    });
    await expect(session.responseBody({ webContentsId: 1, requestId: "nope" })).rejects.toThrow("No request nope");
  });

  it("snapshots the page or one element's subtree", async () => {
    const page = fakePage({
      "Page.getFrameTree": frameTree,
      "DOM.getDocument": () => ({ root: { nodeId: 1 } }),
      "DOM.querySelector": (params) => ({ nodeId: params?.selector === "#go" ? 5 : 0 }),
      "DOM.describeNode": () => ({ node: { backendNodeId: 50 } }),
      "Accessibility.getFullAXTree": () => ({
        nodes: [
          { nodeId: "1", role: { value: "RootWebArea" }, name: { value: "X" }, childIds: ["2"] },
          { nodeId: "2", role: { value: "button" }, name: { value: "Go" }, backendDOMNodeId: 50 },
        ],
      }),
    });
    const session = new PageSession(page.contents, scaleDown);

    expect(await session.snapshot({ webContentsId: 1 })).toEqual({
      url: "http://x/",
      title: "X",
      text: '- RootWebArea "X"\n  - button "Go" [ref=50]',
      truncated: false,
    });
    expect((await session.snapshot({ webContentsId: 1, selector: "#go" })).text).toBe('- button "Go" [ref=50]');
    await expect(session.snapshot({ webContentsId: 1, selector: ".missing" })).rejects.toThrow(
      "No element matches .missing",
    );
  });

  it("captures the viewport, the whole page or an element, scaled down", async () => {
    const page = fakePage({
      "Page.getFrameTree": frameTree,
      "Page.captureScreenshot": () => ({ data: "png" }),
      "Page.getLayoutMetrics": () => ({
        cssLayoutViewport: { pageX: 0, pageY: 100 },
        cssContentSize: { width: 800, height: 50_000 },
      }),
      "DOM.getDocument": () => ({ root: { nodeId: 1 } }),
      "DOM.querySelector": () => ({ nodeId: 5 }),
      "DOM.describeNode": () => ({ node: { backendNodeId: 50 } }),
      "DOM.getBoxModel": () => ({ model: { border: [10, 20, 110, 20, 110, 70, 10, 70] } }),
    });
    const session = new PageSession(page.contents, scaleDown);
    const captures = () => page.commands.filter(([method]) => method === "Page.captureScreenshot").map(([, p]) => p);

    expect(await session.screenshot({ webContentsId: 1, maxWidth: 640 })).toEqual({
      data: "scaled:png",
      mimeType: "image/png",
      width: 10,
      height: 5,
    });
    expect(scaleDown).toHaveBeenLastCalledWith("png", 640);
    await session.screenshot({ webContentsId: 1, fullPage: true });
    await session.screenshot({ webContentsId: 1, selector: "#go" });

    expect(captures()).toEqual([
      { format: "png" },
      { format: "png", clip: { x: 0, y: 0, width: 800, height: 10_000, scale: 1 }, captureBeyondViewport: true },
      { format: "png", clip: { x: 10, y: 120, width: 100, height: 50, scale: 1 }, captureBeyondViewport: true },
    ]);
  });
});

describe("PageDevtools", () => {
  it("knows only tracked pages, until they are destroyed", async () => {
    const page = fakePage({ "Page.getFrameTree": frameTree });
    const lifecycle = new EventEmitter();
    const devtools = new PageDevtools(scaleDown);
    devtools.track({ ...page.contents, id: 7, once: (event, listener) => lifecycle.once(event, listener) });

    expect(devtools.page(7)).toBeInstanceOf(PageSession);
    expect(() => devtools.page(1)).toThrow("Web contents 1 is not a browser page");
    lifecycle.emit("destroyed");
    expect(() => devtools.page(7)).toThrow("not a browser page");
  });
});

describe("PageSession actions", () => {
  function pageAt(url: string) {
    const page = fakePage({
      "Page.getFrameTree": frameTree,
      "Runtime.evaluate": () => ({ result: { type: "number", value: 2 } }),
      "DOM.getContentQuads": () => ({ quads: [[0, 0, 2, 0, 2, 2, 0, 2]] }),
    });
    page.contents.getURL = () => url;
    return page;
  }

  it("acts on a local development page and reports where the page is after", async () => {
    const page = pageAt("http://localhost:3000/");
    const session = new PageSession(page.contents, scaleDown);

    expect(await session.evaluate({ webContentsId: 1, expression: "1 + 1" })).toMatchObject({ value: "2" });
    expect(await session.click({ webContentsId: 1, ref: 4 })).toEqual({ url: "http://localhost:3000/", title: "X" });
    expect(await session.type({ webContentsId: 1, ref: 4, text: "a" })).toMatchObject({ title: "X" });
  });

  it("acts on this machine's own address", async () => {
    const session = new PageSession(pageAt("http://192.168.1.20:3000/").contents, scaleDown, () => ["192.168.1.20"]);
    await expect(session.click({ webContentsId: 1, ref: 4 })).resolves.toBeDefined();
  });

  it("refuses any other page before attaching", async () => {
    const page = pageAt("https://github.com/");
    const session = new PageSession(page.contents, scaleDown);

    await expect(session.evaluate({ webContentsId: 1, expression: "document.cookie" })).rejects.toThrow(
      "only on local development pages",
    );
    await expect(session.click({ webContentsId: 1, ref: 4 })).rejects.toThrow("this page is https://github.com/");
    await expect(session.type({ webContentsId: 1, ref: 4, text: "x" })).rejects.toThrow("local development");
    expect(page.commands).toEqual([]);
  });
});
