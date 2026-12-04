import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useQuery } from "@tanstack/react-query";
import type { Preference } from "../preference";
import { preferenceQueries } from "../queries/preferenceQueries";

/** The stored value; undefined until it has loaded. */
export function usePreference<T>(preference: Preference<T>): T | undefined {
  return useQuery(preferenceQueries.value(useQueryScope(), preference), rendererQueryClient).data;
}

/** The value to show: the stored one, or the defaults until it has loaded. Only for how things look. */
export function useDisplayPreference<T>(preference: Preference<T>): T {
  return usePreference(preference) ?? preference.parse(undefined);
}
