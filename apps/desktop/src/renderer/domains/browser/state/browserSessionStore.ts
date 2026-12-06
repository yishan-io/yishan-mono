import { generateId } from "@shared/ids/generateId";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The browser pages the renderer shows, one tab each.
 *
 * One session per page: `id` is the tab id and the key of its webview. A page
 * keeps its identity while it navigates, so `url` is where the page is now and
 * the dedupe rule looks at it. Nothing is persisted.
 */
export type BrowserSession = {
  id: string;
  workspaceId: string;
  /** Where the page is now; empty for a blank page. */
  url: string;
  /** The page's title as the tab shows it. */
  title: string;
  faviconUrl?: string;
  /** Select the tab when it appears. */
  shouldSelect: boolean;
  /** An address to load as if typed in the address bar (an agent's request); the view clears it. */
  navigateTo?: string;
};

export type OpenBrowserSessionInput = {
  workspaceId: string;
  url: string;
  /** Show the page that already has this URL in the workspace, when there is one (default true). */
  reuseExisting?: boolean;
};

export type BrowserSessionState = {
  sessions: Record<string, BrowserSession>;
  /** When each page was last selected in its pane (ms since epoch), to find the one the user saw last. */
  lastShownAt: Record<string, number>;
  /** Opens a page, or reveals the workspace's page that already shows `url`. Returns the session id. */
  open: (input: OpenBrowserSessionInput) => string;
  /** The page navigated (an empty string for a blank page). */
  setUrl: (id: string, url: string) => void;
  setTitle: (id: string, title: string) => void;
  setFaviconUrl: (id: string, faviconUrl: string | undefined) => void;
  clearReveal: (id: string) => void;
  /** Selects the page's tab. */
  reveal: (id: string) => void;
  /** The page's tab was selected in its pane. */
  markShown: (id: string) => void;
  /** Loads `url` in the page as the address bar would (the same address reloads). */
  requestNavigation: (id: string, url: string) => void;
  clearNavigation: (id: string) => void;
  remove: (id: string) => void;
  removeWhere: (matches: (session: BrowserSession) => boolean) => void;
};

/** The title a page has until the site names it. */
export const DEFAULT_BROWSER_TITLE = "Browser";

export const browserSessionStore = create<BrowserSessionState>()(
  immer((set, get) => ({
    sessions: {},
    lastShownAt: {},
    open: (input) => {
      const existing =
        input.reuseExisting === false
          ? undefined
          : Object.values(get().sessions).find(
              (session) => session.workspaceId === input.workspaceId && session.url === input.url,
            );
      if (existing) {
        set((state) => {
          const session = state.sessions[existing.id];
          if (session) session.shouldSelect = true;
        });
        return existing.id;
      }
      const id = generateId();
      set((state) => {
        state.sessions[id] = {
          id,
          workspaceId: input.workspaceId,
          url: input.url.trim(),
          title: DEFAULT_BROWSER_TITLE,
          shouldSelect: true,
        };
      });
      return id;
    },
    setUrl: (id, url) => {
      set((state) => {
        const session = state.sessions[id];
        if (session && session.url !== url) session.url = url;
      });
    },
    setTitle: (id, title) => {
      set((state) => {
        const session = state.sessions[id];
        if (session && session.title !== title) session.title = title;
      });
    },
    setFaviconUrl: (id, faviconUrl) => {
      const next = faviconUrl?.trim() || undefined;
      set((state) => {
        const session = state.sessions[id];
        if (session && session.faviconUrl !== next) session.faviconUrl = next;
      });
    },
    clearReveal: (id) => {
      set((state) => {
        const session = state.sessions[id];
        if (session?.shouldSelect) session.shouldSelect = false;
      });
    },
    reveal: (id) => {
      set((state) => {
        const session = state.sessions[id];
        if (session) session.shouldSelect = true;
      });
    },
    markShown: (id) => {
      set((state) => {
        if (state.sessions[id]) state.lastShownAt[id] = Date.now();
      });
    },
    requestNavigation: (id, url) => {
      set((state) => {
        const session = state.sessions[id];
        if (session) session.navigateTo = url;
      });
    },
    clearNavigation: (id) => {
      set((state) => {
        const session = state.sessions[id];
        if (session?.navigateTo !== undefined) session.navigateTo = undefined;
      });
    },
    remove: (id) => {
      set((state) => {
        delete state.sessions[id];
        delete state.lastShownAt[id];
      });
    },
    removeWhere: (matches) => {
      set((state) => {
        for (const session of Object.values(state.sessions)) {
          if (!matches(session)) continue;
          delete state.sessions[session.id];
          delete state.lastShownAt[session.id];
        }
      });
    },
  })),
);
