import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { Preference } from "./preference";
import { preferenceQueries } from "./queries/preferenceQueries";

/** Caches a preference value for the current session scope, as if loaded; defaults fill what is left out. */
export function seedPreference<T>(preference: Preference<T>, fields: Partial<T> = {}): void {
  rendererQueryClient.setQueryData(
    preferenceQueries.value(getQueryScope(), preference).queryKey,
    preference.parse(fields),
  );
}

/** The cached preference value of the current session scope. */
export function cachedPreference<T>(preference: Preference<T>): T | undefined {
  return rendererQueryClient.getQueryData(preferenceQueries.value(getQueryScope(), preference).queryKey);
}
