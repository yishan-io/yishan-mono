// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  openLink: vi.fn(),
  webLinksOpenHandler: null as ((event: MouseEvent, uri: string) => void) | null,
}));

vi.mock("@renderer/domains/browser", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/browser")>();
  return {
    ...actual,
    openLink: (options: { url: string; workspaceId?: string }) => mocks.openLink(options),
  };
});

vi.mock("@xterm/addon-web-links", () => ({
  WebLinksAddon: class {
    constructor(openHandler: (event: MouseEvent, uri: string) => void) {
      mocks.webLinksOpenHandler = openHandler;
    }

    activate(): void {}

    dispose(): void {}
  },
}));

const webgl = vi.hoisted(() => ({ instances: [] as Array<{ lose: () => void; dispose: ReturnType<typeof vi.fn> }> }));

vi.mock("@xterm/addon-webgl", () => ({
  WebglAddon: class {
    lose: () => void = () => undefined;
    dispose = vi.fn();
    constructor() {
      webgl.instances.push(this);
    }
    onContextLoss(listener: () => void) {
      this.lose = listener;
    }
  },
}));

import { createTerminalLinkHandler, loadTerminalAddons, startWebgl } from "./addons";

describe("loadTerminalAddons", () => {
  it("loads fit addon first and then the others", () => {
    const terminal = {
      loadAddon: vi.fn(),
    };
    const logger = {
      warn: vi.fn(),
    };

    const addons = loadTerminalAddons(terminal, logger);

    expect(terminal.loadAddon.mock.calls[0]?.[0]).toBe(addons.fitAddon);
    expect(terminal.loadAddon.mock.calls[1]?.[0]).toBe(addons.searchAddon);
  });

  it("logs and continues when an addon fails to load", () => {
    let attempt = 0;
    const terminal = {
      loadAddon: vi.fn(() => {
        attempt += 1;
        if (attempt === 3) {
          throw new Error("clipboard init failed");
        }
      }),
    };
    const logger = {
      warn: vi.fn(),
    };

    loadTerminalAddons(terminal, logger);

    // Addons after the failing one are still loaded.
    expect(terminal.loadAddon.mock.calls.length).toBeGreaterThan(3);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      "Failed to load xterm clipboard addon",
      expect.objectContaining({ message: "clipboard init failed" }),
    );
  });

  it("opens xterm links through desktop host bridge", async () => {
    const terminal = {
      loadAddon: vi.fn(),
    };
    const logger = {
      warn: vi.fn(),
    };
    const windowOpen = vi.spyOn(window, "open");
    mocks.openLink.mockResolvedValueOnce({ opened: true });

    loadTerminalAddons(terminal, logger);

    const preventDefault = vi.fn();
    mocks.webLinksOpenHandler?.({ preventDefault } as unknown as MouseEvent, "https://yishan.io/docs");

    expect(preventDefault).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(mocks.openLink).toHaveBeenCalledWith({ url: "https://yishan.io/docs" });
    });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(windowOpen).not.toHaveBeenCalled();
    windowOpen.mockRestore();
  });

  it("logs when host bridge rejects one xterm URL", async () => {
    const terminal = {
      loadAddon: vi.fn(),
    };
    const logger = {
      warn: vi.fn(),
    };
    mocks.openLink.mockResolvedValueOnce({
      opened: false,
      reason: "unsupported-protocol",
    });

    loadTerminalAddons(terminal, logger);

    const preventDefault = vi.fn();
    mocks.webLinksOpenHandler?.({ preventDefault } as unknown as MouseEvent, "file:///tmp/private.txt");

    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith("Failed to open xterm external link (unsupported-protocol)", {
        uri: "file:///tmp/private.txt",
      });
    });
  });

  it("opens OSC 8 hyperlinks through openLink instead of window.open", async () => {
    const logger = { warn: vi.fn() };
    const windowOpen = vi.spyOn(window, "open");
    const confirmSpy = vi.spyOn(window, "confirm");
    mocks.openLink.mockResolvedValueOnce({ opened: true });

    const handler = createTerminalLinkHandler(logger);
    const preventDefault = vi.fn();
    const range = { start: { x: 1, y: 1 }, end: { x: 10, y: 1 } };
    handler.activate({ preventDefault } as unknown as MouseEvent, "https://yishan.io/pr/1", range);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(mocks.openLink).toHaveBeenCalledWith({ url: "https://yishan.io/pr/1" });
    });
    expect(windowOpen).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    windowOpen.mockRestore();
    confirmSpy.mockRestore();
  });
});

describe("startWebgl", () => {
  const logger = { warn: vi.fn() };
  const onReload = vi.fn();

  function createTerminal() {
    const loseContext = vi.fn();
    const element = document.createElement("div");
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue({ getExtension: () => ({ loseContext }) } as never);
    element.append(canvas);
    return { terminal: { loadAddon: vi.fn(), element }, loseContext };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    webgl.instances.length = 0;
    onReload.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives its context back when the terminal is hidden", () => {
    const { terminal, loseContext } = createTerminal();
    const stop = startWebgl(terminal, onReload, logger);
    expect(terminal.loadAddon).toHaveBeenCalledOnce();

    stop();
    stop();

    expect(webgl.instances[0]?.dispose).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it("loads again after a lost context, unless the terminal is hidden by then", () => {
    const { terminal } = createTerminal();
    const stop = startWebgl(terminal, onReload, logger);
    webgl.instances[0]?.lose();
    vi.advanceTimersByTime(500);
    expect(terminal.loadAddon).toHaveBeenCalledTimes(2);

    expect(onReload).toHaveBeenCalledOnce();

    webgl.instances[1]?.lose();
    stop();
    vi.advanceTimersByTime(500);
    expect(terminal.loadAddon).toHaveBeenCalledTimes(2);
    expect(onReload).toHaveBeenCalledOnce();
  });

  // Last: it turns WebGL off for good.
  it("leaves every terminal with the DOM renderer once WebGL fails to start", () => {
    const { terminal } = createTerminal();
    terminal.loadAddon.mockImplementation(() => {
      throw new Error("no webgl support");
    });
    startWebgl(terminal, onReload, logger)();
    startWebgl(terminal, onReload, logger)();

    expect(terminal.loadAddon).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith("Failed to load xterm webgl addon", expect.any(Error));
  });
});
