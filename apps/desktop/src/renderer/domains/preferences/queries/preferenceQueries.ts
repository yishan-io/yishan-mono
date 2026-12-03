import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import { type Preference, toFields } from "../preference";

/** Preferences belong to the user, not to an organization; the daemon has one database per account. */
export const PREFERENCE_SCOPE = "user";

export const preferenceQueries = {
  /** Only this app writes them, so a loaded value stays fresh. */
  value: <T>({ userId, daemonId }: QueryScope, preference: Preference<T>) =>
    queryOptions({
      queryKey: [{ userId, daemonId }, "preference", preference.key],
      queryFn: () => loadPreference(preference),
      networkMode: "always",
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
    }),
};

async function loadPreference<T>({ key, parse, legacyStorageKey }: Preference<T>): Promise<T> {
  const address = { scope: PREFERENCE_SCOPE, key };
  const stored = await daemonClient.call("preferences.get", address);
  if (stored.found) return parse(stored.value);
  const legacy = legacyStorageKey ? readLegacy(legacyStorageKey) : undefined;
  if (legacy === undefined) return parse(undefined);
  const imported = await daemonClient.call("preferences.set", {
    ...address,
    value: parse(legacy),
    initializeOnly: true,
  });
  return parse(imported.value);
}

/** The state a persisted Zustand store left in localStorage. */
function readLegacy(storageKey: string): unknown {
  try {
    return toFields(JSON.parse(localStorage.getItem(storageKey) ?? "null")).state;
  } catch {
    return undefined;
  }
}
