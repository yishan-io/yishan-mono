/**
 * What the main process reads from a browser page through the Chrome DevTools
 * Protocol, for agents: console output, network requests, an accessibility
 * snapshot and screenshots. A page is named by its guest `webContentsId`;
 * only browser tab pages are accepted.
 */
export type PageTarget = { webContentsId: number };

export type PageConsoleLevel = "debug" | "info" | "warning" | "error";

/** One console message, uncaught exception or browser message (a failed load, a violation). */
export type PageConsoleEntry = {
  level: PageConsoleLevel;
  /** `console`: the page called console.*; `exception`: an uncaught error; otherwise the browser's source (`network`, `violation`, ...). */
  source: string;
  text: string;
  /** Where it was raised, 1-based. */
  url?: string;
  line?: number;
  column?: number;
  /** The top frames, one per line. */
  stack?: string;
  /** Milliseconds since the epoch. */
  timestamp: number;
  /** The page load it belongs to (see `PageLoad`). */
  load: number;
};

/** A document load of the page's main frame; numbered from 1 in the order they happened. */
export type PageLoad = { index: number; url: string };

export type PageConsoleQuery = PageTarget & {
  /** Default: all levels. */
  levels?: PageConsoleLevel[];
  /** Include entries of earlier loads too (default: only the current load). */
  includeEarlierLoads?: boolean;
  /** The newest entries returned at most (default 50). */
  limit?: number;
};

export type PageConsoleResult = {
  entries: PageConsoleEntry[];
  /** Matching entries left out by the limit (the oldest ones). */
  omitted: number;
  load: PageLoad;
};

export type PageRequest = {
  /** The CDP request id, for `responseBody`. */
  id: string;
  method: string;
  url: string;
  /** `Document`, `XHR`, `Fetch`, `Script`, ... */
  resourceType?: string;
  status?: number;
  statusText?: string;
  mimeType?: string;
  /** Why it failed without a response (`net::ERR_...`, blocked, canceled). */
  failure?: string;
  /** Set once the request finished or failed. */
  durationMs?: number;
  encodedBytes?: number;
  /** Milliseconds since the epoch. */
  startedAt: number;
  load: number;
};

export type PageNetworkQuery = PageTarget & {
  /** Only requests that failed or got a status of 400 or more (default true). */
  failedOnly?: boolean;
  /** Only requests whose URL contains this text. */
  urlContains?: string;
  includeEarlierLoads?: boolean;
  /** The newest requests returned at most (default 50). */
  limit?: number;
};

export type PageNetworkResult = {
  requests: PageRequest[];
  omitted: number;
  load: PageLoad;
};

export type PageResponseBodyQuery = PageTarget & {
  requestId: string;
  /** Longest body returned, in characters (default 8192). */
  maxLength?: number;
};

export type PageResponseBodyResult = {
  body: string;
  /** The body is binary, as base64. */
  base64Encoded: boolean;
  truncated: boolean;
};

export type PageSnapshotQuery = PageTarget & {
  /** Only the subtree of the first element matching this CSS selector. */
  selector?: string;
  /** Longest snapshot returned, in characters (default 16000). */
  maxLength?: number;
};

export type PageSnapshotResult = {
  url: string;
  title: string;
  /** The accessibility tree as indented lines: `- role "name" [state] [ref=N]`. */
  text: string;
  truncated: boolean;
};

export type PageScreenshotQuery = PageTarget & {
  /** The whole page instead of the visible part. */
  fullPage?: boolean;
  /** Only the first element matching this CSS selector. */
  selector?: string;
  /** Wider images are scaled down to this width (default 1280). */
  maxWidth?: number;
};

export type PageScreenshotResult = {
  /** PNG, base64. */
  data: string;
  mimeType: "image/png";
  width: number;
  height: number;
};

/*
 * Actions, allowed only on local development pages (localhost, 127.0.0.1,
 * *.localhost, *.local, this machine's addresses, Yishan's local files).
 */

export type PageEvaluateQuery = PageTarget & {
  /** A JavaScript expression, run in the page; a promise is awaited. */
  expression: string;
  /** Longest value returned, in characters (default 8192). */
  maxLength?: number;
};

export type PageEvaluateResult = {
  /** The value as JSON when it has one, otherwise as text (`undefined`, a function's source). */
  value: string;
  /** Its JavaScript type: `object`, `string`, `undefined`, ... */
  type: string;
  truncated: boolean;
};

/** An element by the `ref` a snapshot gave it. */
export type PageElementQuery = PageTarget & { ref: number };

export type PageTypeQuery = PageElementQuery & {
  text: string;
  /** Replace what the field holds instead of inserting at the caret. */
  clear?: boolean;
  /** Press Enter afterwards. */
  submit?: boolean;
};

/** The page after an action. */
export type PageActionResult = { url: string; title: string };
