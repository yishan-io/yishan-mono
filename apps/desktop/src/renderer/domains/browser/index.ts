/**
 * Browser Domain public API.
 *
 * Owns the webview browsing surface: browser pages (the browser session store
 * and its tab kind), BrowserView, UrlBar, webview lifecycle, URL rules, browser
 * history, and the Electron host interactions behind them. App registers
 * `browserTabKind` and follows its sessions; other Domains use browser through
 * this file only.
 */
export { browserTabKind } from "./features/browse/browserTabKind";
export { reloadWebview } from "./runtime/webviewRegistry";
export { openBrowser, openLink } from "./openLink";
export { LinkSettingsView } from "./features/link-settings/LinkSettingsView";
export { startBrowserSessionSync } from "./subscriptions/browserSessionSync";
export { startBrowserAgentHost } from "./subscriptions/browserAgentHost";
