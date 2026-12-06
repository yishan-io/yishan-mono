import type { PageContents, ScaleDownPng } from "./pageSession";
import { PageSession } from "./pageSession";

/** A guest page as it is tracked: the parts of `WebContents` used here. */
export type TrackedContents = PageContents & {
  id: number;
  once: (event: "destroyed", listener: () => void) => unknown;
};

/**
 * The browser tab pages agents may inspect, by guest `webContentsId`. Only
 * pages tracked when a `<webview>` attached are known, so the app's own
 * renderer is never reachable.
 */
export class PageDevtools {
  private readonly pages = new Map<number, PageSession>();

  constructor(
    private readonly scaleDown: ScaleDownPng,
    /** This machine's addresses, whose pages agents may act on (see `isDevAddress`). */
    private readonly ownAddresses: () => readonly string[] = () => [],
  ) {}

  /** Starts recording a browser tab page until it is destroyed. */
  track(contents: TrackedContents): void {
    if (this.pages.has(contents.id)) return;
    const page = new PageSession(contents, this.scaleDown, this.ownAddresses);
    this.pages.set(contents.id, page);
    contents.once("destroyed", () => this.pages.delete(contents.id));
    // A page that cannot be attached now is attached again when it is first asked about.
    page.attach().catch((error: unknown) => console.warn("Failed to attach to a browser page", error));
  }

  /** The tracked page; throws for any other webContents. */
  page(webContentsId: number): PageSession {
    const page = this.pages.get(webContentsId);
    if (!page) throw new Error(`Web contents ${webContentsId} is not a browser page`);
    return page;
  }
}
