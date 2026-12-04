import { openLink } from "@renderer/domains/browser";
import { ClipboardAddon } from "@xterm/addon-clipboard";
import { FitAddon } from "@xterm/addon-fit";
import { ImageAddon } from "@xterm/addon-image";
import { SearchAddon } from "@xterm/addon-search";
import { WebFontsAddon } from "@xterm/addon-web-fonts";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import type { ILinkHandler, ITerminalAddon, Terminal } from "@xterm/xterm";

type Logger = Pick<Console, "warn">;

type TerminalAddons = {
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
};

const WEBGL_RELOAD_DELAY_MS = 500;

/** WebGL failed to start once, so every terminal stays with the DOM renderer. */
let isWebglBroken = false;

/**
 * Loads the addons a terminal keeps for its whole life and returns the fit/search addons used by the view.
 *
 * IMPORTANT: Must be called **after** `terminal.open()` so xterm's internal
 * viewport and link layer are fully initialized before addons access them.
 */
export function loadTerminalAddons(terminal: Pick<Terminal, "loadAddon">, logger: Logger = console): TerminalAddons {
  const fitAddon = new FitAddon();
  const searchAddon = new SearchAddon({
    highlightLimit: 1_000,
  });

  loadAddonSafely(terminal, fitAddon, logger, "fit");
  loadAddonSafely(terminal, searchAddon, logger, "search");
  loadAddonSafely(terminal, new ClipboardAddon(), logger, "clipboard");
  loadAddonSafely(terminal, new ImageAddon(), logger, "image");
  loadAddonSafely(terminal, new WebFontsAddon(), logger, "web-fonts");
  loadAddonSafely(
    terminal,
    new WebLinksAddon((event, uri) => void openExternalLink(event, uri, logger)),
    logger,
    "web-links",
  );

  return {
    fitAddon,
    searchAddon,
  };
}

/**
 * Renders a terminal with WebGL until the returned function is called. Use it only while the terminal
 * is shown: the browser allows few WebGL contexts and takes the oldest away when there are more.
 * Its cells differ in size from the DOM renderer's, so fit after the call and on `onReload`.
 */
export function startWebgl(
  terminal: Pick<Terminal, "loadAddon" | "element">,
  onReload: () => void,
  logger: Logger = console,
): () => void {
  let addon: WebglAddon | null = null;
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;

  const unload = () => {
    if (!addon) return;
    const context = findWebglContext(terminal.element);
    try {
      addon.dispose();
    } catch (error) {
      logger.warn("Failed to dispose xterm webgl addon", error);
    }
    addon = null;
    // Disposing leaves the context to the garbage collector; until then it counts.
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  };
  const load = () => {
    if (isWebglBroken) return;
    const next = new WebglAddon();
    next.onContextLoss(() => {
      logger.warn("xterm WebGL context lost, reloading WebGL addon");
      unload();
      // The GPU needs a moment to recover.
      reloadTimer = setTimeout(() => {
        load();
        onReload();
      }, WEBGL_RELOAD_DELAY_MS);
    });
    if (loadAddonSafely(terminal, next, logger, "webgl")) addon = next;
    else isWebglBroken = true;
  };

  load();
  return () => {
    clearTimeout(reloadTimer);
    unload();
  };
}

function findWebglContext(element: HTMLElement | undefined): WebGL2RenderingContext | null {
  for (const canvas of element?.querySelectorAll("canvas") ?? []) {
    // A canvas that already draws in 2D answers null.
    const context = canvas.getContext("webgl2");
    if (context) return context;
  }
  return null;
}

/** Safely loads an addon and logs a warning when the addon fails to initialize. */
function loadAddonSafely(
  terminal: Pick<Terminal, "loadAddon">,
  addon: ITerminalAddon,
  logger: Logger,
  addonName: string,
): boolean {
  try {
    terminal.loadAddon(addon);
    return true;
  } catch (error) {
    logger.warn(`Failed to load xterm ${addonName} addon`, error);
    return false;
  }
}

/**
 * Handles OSC 8 hyperlinks (escape-sequence links such as the ones Claude Code
 * prints). xterm routes these through the `linkHandler` option, not
 * WebLinksAddon; without it xterm falls back to `confirm()` + `window.open()`
 * and bypasses the built-in browser.
 */
export function createTerminalLinkHandler(logger: Logger = console): ILinkHandler {
  return {
    activate: (event, uri) => void openExternalLink(event, uri, logger),
  };
}

async function openExternalLink(event: MouseEvent, uri: string, logger: Logger): Promise<void> {
  event.preventDefault();
  try {
    const result = await openLink({ url: uri });
    if (!result.opened) {
      logger.warn(`Failed to open xterm external link (${result.reason})`, { uri });
    }
  } catch (error) {
    logger.warn("Failed to open xterm external link", error);
  }
}
