import { type DaemonRequest, request } from "./client";

/** A missing key has no value; JSON null is a present value. */
export type PreferenceResult<T = unknown> = { found: false } | { found: true; value: T };

/** Shared scoped JSON key-value store on the daemon; domain adapters own keys and value shapes. */
export class PreferencesClient {
  constructor(private readonly invoke: DaemonRequest) {}

  /** Reads a scoped JSON value without substituting defaults. */
  get<T = unknown>(scope: string, key: string): Promise<PreferenceResult<T>> {
    return this.invoke("preferences.get", { scope, key });
  }

  /** Returns the stored value, which is a concurrent initialization's winner when `initializeOnly` lost. */
  set<T>(scope: string, key: string, value: T, initializeOnly = false): Promise<{ found: true; value: T }> {
    return this.invoke("preferences.set", { scope, key, value, ...(initializeOnly ? { initializeOnly: true } : {}) });
  }
}

/** Renderer-wide preferences transport used only by concrete domain boundaries. */
export const preferencesClient = new PreferencesClient(request);
