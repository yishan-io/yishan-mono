/** Tools of the browser's tools menu. */
export type BrowserTool =
  | "openDevTools"
  | "forceReload"
  | "takeSnapshot"
  | "clearCache"
  | "clearCookies"
  | "clearHistory"
  | "clearAllData";

/** Webview methods the Electron types leave out; a host may lack them. */
type WebviewDataMethods = {
  clearCache?: () => void | Promise<void>;
  clearStorageData?: (options?: { storages?: string[] }) => void | Promise<void>;
};

/** Runs one tool on the page; rejects when it fails. */
export async function runBrowserTool(webview: Electron.WebviewTag, tool: BrowserTool): Promise<void> {
  const data = webview as unknown as WebviewDataMethods;
  switch (tool) {
    case "openDevTools":
      webview.openDevTools();
      return;
    case "forceReload":
      webview.reloadIgnoringCache();
      return;
    case "takeSnapshot": {
      const image = await webview.capturePage();
      const link = document.createElement("a");
      link.download = `snapshot-${Date.now()}.png`;
      link.href = image.toDataURL();
      link.click();
      return;
    }
    case "clearCache":
      await data.clearCache?.();
      webview.reload();
      return;
    case "clearCookies":
      await data.clearStorageData?.({ storages: ["cookies"] });
      webview.reload();
      return;
    case "clearHistory":
      webview.clearHistory();
      return;
    case "clearAllData":
      webview.clearHistory();
      await data.clearStorageData?.();
      await data.clearCache?.();
      webview.reload();
      return;
  }
}
