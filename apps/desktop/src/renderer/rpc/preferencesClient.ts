import type { Preference } from "@shared/contracts/generated/daemon";
import { type DaemonCall, call } from "./client";

/** A missing key has no value; JSON null is a present value. */
export type PreferenceResult<T = unknown> = Omit<Preference, "value"> & ({ found: false } | { found: true; value: T });

/** Shared scoped JSON key-value store on the daemon; domain adapters own keys and value shapes. */
export class PreferencesClient {
  constructor(private readonly invoke: DaemonCall) {}

  /** Reads a scoped JSON value; T is the caller's schema declaration, not runtime validation. */
  get<T = unknown>(scope: string, key: string): Promise<PreferenceResult<T>> {
    // The store guarantees found/value presence; the opaque value's schema belongs to the caller.
    return this.invoke("preferences.get", { scope, key }) as Promise<PreferenceResult<T>>;
  }

  /** Returns the stored value, which is a concurrent initialization's winner when initializeOnly lost. */
  set<T>(
    scope: string,
    key: string,
    value: T,
    initializeOnly = false,
  ): Promise<Extract<PreferenceResult<T>, { found: true }>> {
    // A successful set always returns a present value; T remains the caller's declared schema.
    return this.invoke("preferences.set", {
      scope,
      key,
      value,
      ...(initializeOnly ? { initializeOnly: true } : {}),
    }) as Promise<Extract<PreferenceResult<T>, { found: true }>>;
  }
}

/** Renderer-wide preferences transport used only by concrete domain boundaries. */
export const preferencesClient = new PreferencesClient(call);
