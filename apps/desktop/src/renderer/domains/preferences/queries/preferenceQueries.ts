import { type QueryScope, getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { Preference } from "../preference";

/** Preferences belong to the user of this machine. */
export const PREFERENCE_SCOPE = "user";

export const preferenceQueries = {
  /** Only this app writes the values, so a loaded one stays fresh. */
  value: <T>(scope: QueryScope, preference: Preference<T>) =>
    queryOptions({
      queryKey: [scope, "preference", preference.key],
      queryFn: () => loadPreference(preference),
      networkMode: "always",
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
    }),
};

/** The stored value, loaded first when needed. */
export async function getPreference<T>(preference: Preference<T>): Promise<T> {
  return rendererQueryClient.ensureQueryData(preferenceQueries.value(getQueryScope(), preference));
}

async function loadPreference<T>({ key, parse }: Preference<T>): Promise<T> {
  const stored = await daemonClient.call("preferences.get", { scope: PREFERENCE_SCOPE, key });
  return parse(stored.found ? stored.value : undefined);
}
