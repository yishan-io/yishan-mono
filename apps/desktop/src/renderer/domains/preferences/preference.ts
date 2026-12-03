/** One group of user settings, stored as one value in the daemon's preferences. */
export type Preference<T> = {
  key: string;
  /** Turns the stored JSON into the value; anything missing or invalid gets its default. */
  parse: (stored: unknown) => T;
  /** The localStorage entry that held these settings before; imported once when the daemon has none. */
  legacyStorageKey?: string;
};

/** The stored JSON as an object to read fields from. */
export function toFields(stored: unknown): Record<string, unknown> {
  return stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
}
