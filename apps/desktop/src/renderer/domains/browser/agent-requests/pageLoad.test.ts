import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForLoad, webContentsIdOf } from "./pageLoad";

/** A webview stand-in: events like the real one; `loading` is what isLoading reports. */
function fakeWebview(loading = false) {
  const target = new EventTarget();
  const webview = Object.assign(target, {
    isLoading: () => loading,
    getWebContentsId: () => 4,
  }) as unknown as Electron.WebviewTag;
  const emit = (name: string, detail: Record<string, unknown> = {}) =>
    target.dispatchEvent(Object.assign(new Event(name), detail));
  return { webview, emit };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("waitForLoad", () => {
  it("resolves when a load that started stops", async () => {
    const { webview, emit } = fakeWebview();
    const result = waitForLoad(webview, 10_000);
    emit("did-start-loading");
    emit("did-stop-loading");
    await expect(result).resolves.toEqual({ loading: false });
  });

  it("ignores a stop that came before its start, and waits for the load in progress", async () => {
    const { webview, emit } = fakeWebview(true);
    const result = waitForLoad(webview, 10_000);
    emit("did-stop-loading");
    await expect(result).resolves.toEqual({ loading: false });
  });

  it("reports a main-frame failure but not an aborted load or a subframe failure", async () => {
    const { webview, emit } = fakeWebview();
    const result = waitForLoad(webview, 10_000);
    emit("did-start-loading");
    emit("did-fail-load", {
      errorCode: -3,
      errorDescription: "ERR_ABORTED",
      validatedURL: "http://a",
      isMainFrame: true,
    });
    emit("did-fail-load", {
      errorCode: -105,
      errorDescription: "ERR_NAME",
      validatedURL: "http://ad",
      isMainFrame: false,
    });
    emit("did-fail-load", {
      errorCode: -102,
      errorDescription: "ERR_CONNECTION_REFUSED",
      validatedURL: "http://localhost:3000/",
      isMainFrame: true,
    });
    emit("did-stop-loading");
    await expect(result).resolves.toEqual({
      loading: false,
      loadError: "ERR_CONNECTION_REFUSED: http://localhost:3000/",
    });
  });

  it("ends when no load starts, and reports a load still running at the timeout", async () => {
    const idle = fakeWebview();
    const idleResult = waitForLoad(idle.webview, 10_000);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(idleResult).resolves.toEqual({ loading: false });

    const slow = fakeWebview();
    const slowResult = waitForLoad(slow.webview, 3000);
    slow.emit("did-start-loading");
    await vi.advanceTimersByTimeAsync(3000);
    await expect(slowResult).resolves.toEqual({ loading: true });
  });
});

describe("webContentsIdOf", () => {
  it("is undefined while the page is not attached", () => {
    const detached = {
      getWebContentsId: () => {
        throw new Error("not attached");
      },
    } as unknown as Electron.WebviewTag;
    expect(webContentsIdOf(detached)).toBeUndefined();
    expect(webContentsIdOf(fakeWebview().webview)).toBe(4);
  });
});
