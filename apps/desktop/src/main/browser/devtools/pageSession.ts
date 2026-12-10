import type {
  PageActionResult,
  PageConsoleQuery,
  PageConsoleResult,
  PageElementQuery,
  PageEvaluateQuery,
  PageEvaluateResult,
  PageLoad,
  PageNetworkQuery,
  PageNetworkResult,
  PageResponseBodyQuery,
  PageResponseBodyResult,
  PageScreenshotQuery,
  PageScreenshotResult,
  PageSnapshotQuery,
  PageSnapshotResult,
  PageTypeQuery,
} from "../../../shared/contracts/desktopBridge/devtools";
import { type AXNode, renderAccessibilityTree } from "./accessibilitySnapshot";
import { ConsoleLog, consoleEntryFrom } from "./consoleLog";
import { isDevAddress, notDevAddressError } from "./devAddress";
import { NetworkLog } from "./networkLog";
import { click, evaluate, type } from "./pageInput";

/** The parts of Electron's `Debugger` used here. */
export type PageDebugger = {
  attach: (protocolVersion?: string) => void;
  isAttached: () => boolean;
  sendCommand: (method: string, params?: object) => Promise<unknown>;
  on(event: "message", listener: (event: unknown, method: string, params: unknown) => void): unknown;
  on(event: "detach", listener: (event: unknown, reason: string) => void): unknown;
};

/** The parts of a guest `WebContents` used here. */
export type PageContents = { debugger: PageDebugger; getURL: () => string; getTitle: () => string };

/** Scales a PNG (base64) down to `maxWidth` when it is wider. */
export type ScaleDownPng = (data: string, maxWidth: number) => { data: string; width: number; height: number };

const PROTOCOL_VERSION = "1.3";

/** A command that takes longer fails (a hidden page may never paint a screenshot). */
const COMMAND_TIMEOUT_MS = 15_000;

/** Taller full-page screenshots are cut at this height (CSS pixels). */
const MAX_FULL_PAGE_HEIGHT = 10_000;
const DEFAULT_MAX_WIDTH = 1280;
const DEFAULT_BODY_LENGTH = 8192;
const DEFAULT_SNAPSHOT_LENGTH = 16_000;

type Frame = { id: string; parentId?: string; url: string; loaderId: string };
type Box = { x: number; y: number; width: number; height: number };

/**
 * One browser page seen through the Chrome DevTools Protocol: it records
 * console and network events from the moment it attaches, so an agent asking
 * later still sees what happened, and answers queries about the page. Page
 * loads are numbered so queries can default to the current one.
 */
export class PageSession {
  private readonly consoleLog = new ConsoleLog();
  private readonly networkLog = new NetworkLog();
  private load: PageLoad = { index: 0, url: "" };
  private loaderId: string | undefined;
  private mainFrameId: string | undefined;
  private attaching: Promise<void> | undefined;

  constructor(
    private readonly contents: PageContents,
    private readonly scaleDown: ScaleDownPng,
    private readonly ownAddresses: () => readonly string[] = () => [],
  ) {
    contents.debugger.on("message", (_event, method, params) => this.onEvent(method, params));
    contents.debugger.on("detach", () => {
      this.attaching = undefined;
    });
  }

  /** Attaches the debugger and starts recording; after a detach, the next call attaches again. */
  attach(): Promise<void> {
    if (!this.attaching || !this.contents.debugger.isAttached()) {
      this.attaching = this.start().catch((error: unknown) => {
        this.attaching = undefined;
        throw error;
      });
    }
    return this.attaching;
  }

  async console(query: PageConsoleQuery): Promise<PageConsoleResult> {
    await this.attach();
    return { ...this.consoleLog.query(query, this.load.index), load: { ...this.load } };
  }

  async network(query: PageNetworkQuery): Promise<PageNetworkResult> {
    await this.attach();
    return { ...this.networkLog.query(query, this.load.index), load: { ...this.load } };
  }

  async responseBody(query: PageResponseBodyQuery): Promise<PageResponseBodyResult> {
    await this.attach();
    if (!this.networkLog.get(query.requestId)) throw new Error(`No request ${query.requestId} is recorded`);
    const result = (await this.send("Network.getResponseBody", { requestId: query.requestId })) as {
      body: string;
      base64Encoded: boolean;
    };
    const maxLength = query.maxLength ?? DEFAULT_BODY_LENGTH;
    const truncated = result.body.length > maxLength;
    return {
      body: truncated ? result.body.slice(0, maxLength) : result.body,
      base64Encoded: result.base64Encoded,
      truncated,
    };
  }

  async snapshot(query: PageSnapshotQuery): Promise<PageSnapshotResult> {
    await this.attach();
    const root = query.selector ? await this.backendNodeOf(query.selector) : undefined;
    const { nodes } = (await this.send("Accessibility.getFullAXTree")) as { nodes: AXNode[] };
    const rendered = renderAccessibilityTree(nodes, query.maxLength ?? DEFAULT_SNAPSHOT_LENGTH, root);
    if (!rendered)
      throw new Error(query.selector ? `${query.selector} is not in the accessibility tree` : "The page is empty");
    return { url: this.contents.getURL(), title: this.contents.getTitle(), ...rendered };
  }

  async screenshot(query: PageScreenshotQuery): Promise<PageScreenshotResult> {
    await this.attach();
    const clip = query.selector
      ? await this.elementClip(query.selector)
      : query.fullPage
        ? await this.pageClip()
        : undefined;
    const params = clip
      ? { format: "png", clip: { ...clip, scale: 1 }, captureBeyondViewport: true }
      : { format: "png" };
    const { data } = (await this.send("Page.captureScreenshot", params)) as { data: string };
    const scaled = this.scaleDown(data, query.maxWidth ?? DEFAULT_MAX_WIDTH);
    return { ...scaled, mimeType: "image/png" };
  }

  async evaluate(query: PageEvaluateQuery): Promise<PageEvaluateResult> {
    await this.attachForAction();
    return evaluate(this.send, query.expression, query.maxLength);
  }

  async click(query: PageElementQuery): Promise<PageActionResult> {
    await this.attachForAction();
    await click(this.send, query.ref);
    return this.where();
  }

  async type(query: PageTypeQuery): Promise<PageActionResult> {
    await this.attachForAction();
    await type(this.send, query.ref, query.text, query);
    return this.where();
  }

  /** Attaches, and refuses unless the page is a local development page. */
  private async attachForAction(): Promise<void> {
    const url = this.contents.getURL();
    if (!isDevAddress(url, this.ownAddresses())) throw notDevAddressError(url);
    await this.attach();
  }

  private where(): PageActionResult {
    return { url: this.contents.getURL(), title: this.contents.getTitle() };
  }

  private async start(): Promise<void> {
    if (!this.contents.debugger.isAttached()) this.contents.debugger.attach(PROTOCOL_VERSION);
    // Know the current load before Runtime and Log replay the messages already logged.
    await this.send("Page.enable");
    const { frameTree } = (await this.send("Page.getFrameTree")) as { frameTree: { frame: Frame } };
    this.mainFrameId = frameTree.frame.id;
    this.beginLoad(frameTree.frame.loaderId, frameTree.frame.url);
    await Promise.all([this.send("Runtime.enable"), this.send("Log.enable"), this.send("Network.enable")]);
  }

  private onEvent(method: string, params: unknown): void {
    if (method === "Page.frameNavigated") {
      const frame = (params as { frame?: Frame }).frame;
      if (frame && !frame.parentId) {
        this.mainFrameId = frame.id;
        this.beginLoad(frame.loaderId, frame.url);
      }
      return;
    }
    if (method === "Network.requestWillBeSent") this.noticeDocumentRequest(params);
    if (method.startsWith("Network.")) {
      this.networkLog.handle(method, params, this.load.index);
      return;
    }
    const entry = consoleEntryFrom(method, params, this.load.index);
    if (entry) this.consoleLog.add(entry);
  }

  /** A new document request of the main frame starts a load, so the document's own request belongs to it. */
  private noticeDocumentRequest(params: unknown): void {
    const event = params as {
      requestId?: string;
      loaderId?: string;
      frameId?: string;
      type?: string;
      request?: { url?: string };
    };
    if (event.type !== "Document" || event.frameId !== this.mainFrameId || event.loaderId !== event.requestId) return;
    if (event.loaderId) this.beginLoad(event.loaderId, event.request?.url ?? "");
  }

  /** Starts a load, unless it is the current one (whose URL may have moved on, after a redirect). */
  private beginLoad(loaderId: string, url: string): void {
    if (loaderId === this.loaderId) {
      this.load = { ...this.load, url };
      return;
    }
    this.loaderId = loaderId;
    this.load = { index: this.load.index + 1, url };
  }

  private async backendNodeOf(selector: string): Promise<number> {
    const { root } = (await this.send("DOM.getDocument", { depth: 0 })) as { root: { nodeId: number } };
    const { nodeId } = (await this.send("DOM.querySelector", { nodeId: root.nodeId, selector })) as { nodeId: number };
    if (!nodeId) throw new Error(`No element matches ${selector}`);
    const { node } = (await this.send("DOM.describeNode", { nodeId })) as { node: { backendNodeId: number } };
    return node.backendNodeId;
  }

  /** The element's border box in page coordinates. */
  private async elementClip(selector: string): Promise<Box> {
    const backendNodeId = await this.backendNodeOf(selector);
    await this.send("DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined);
    const { model } = (await this.send("DOM.getBoxModel", { backendNodeId })) as { model: { border: number[] } };
    const xs = model.border.filter((_, index) => index % 2 === 0);
    const ys = model.border.filter((_, index) => index % 2 === 1);
    const box = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
    if (box.width <= 0 || box.height <= 0) throw new Error(`${selector} has no visible box`);
    const { cssLayoutViewport } = (await this.send("Page.getLayoutMetrics")) as {
      cssLayoutViewport: { pageX: number; pageY: number };
    };
    return { ...box, x: box.x + cssLayoutViewport.pageX, y: box.y + cssLayoutViewport.pageY };
  }

  private async pageClip(): Promise<Box> {
    const { cssContentSize } = (await this.send("Page.getLayoutMetrics")) as {
      cssContentSize: { width: number; height: number };
    };
    return { x: 0, y: 0, width: cssContentSize.width, height: Math.min(cssContentSize.height, MAX_FULL_PAGE_HEIGHT) };
  }

  private readonly send = (method: string, params?: object): Promise<unknown> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${method} timed out`)), COMMAND_TIMEOUT_MS);
    });
    return Promise.race([this.contents.debugger.sendCommand(method, params), timeout]).finally(() =>
      clearTimeout(timer),
    );
  };
}
