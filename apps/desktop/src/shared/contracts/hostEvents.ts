import type { AppActionPayload } from "./actions";

/** Auto-update progress, as the update runtime reports it. */
export type DesktopUpdateEventPayload =
  | { status: "checking"; source: "auto" | "manual" }
  | { status: "available"; source: "auto" | "manual"; version?: string }
  | { status: "not-available"; source: "manual" }
  | { status: "error"; source: "manual" | "download"; message: string }
  | {
      status: "downloading";
      version?: string;
      percent?: number;
      transferred?: number;
      total?: number;
      bytesPerSecond?: number;
    }
  | { status: "downloaded"; version?: string };

/** A key press inside a webview guest, forwarded so app shortcuts still work there. */
export type WebviewKeydownPayload = {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/**
 * The events the main process sends the renderer over the host event
 * channel, by name. Names follow the event convention
 * (`<domain>.<subject>.<happening>`); the renderer subscribes with
 * `subscribeHostEvent`.
 */
export type HostEvents = {
  /** A native menu or tray action. */
  "app.action": AppActionPayload;
  /** Auto-update progress. */
  "app.update.changed": DesktopUpdateEventPayload;
  "webview.keydown": WebviewKeydownPayload;
  /** A webview asked to open a new window; the renderer opens it as a tab. */
  "webview.url.open": { url: string };
};

export type HostEventName = keyof HostEvents;

/** One host event on the wire. */
export type HostEventEnvelope = { [Name in HostEventName]: { name: Name; payload: HostEvents[Name] } }[HostEventName];
