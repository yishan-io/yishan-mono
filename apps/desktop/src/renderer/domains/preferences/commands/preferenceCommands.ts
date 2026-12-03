import { getQueryScope } from "@renderer/domains/session";
import { i18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Preference } from "../preference";
import { PREFERENCE_SCOPE, preferenceQueries } from "../queries/preferenceQueries";

/** The stored value, loaded first when needed. */
export async function getPreference<T>(preference: Preference<T>): Promise<T> {
  return rendererQueryClient.ensureQueryData(preferenceQueries.value(getQueryScope(), preference));
}

/**
 * Changes some fields of a preference. A loaded value changes at once; the writes of one preference run
 * in order, and a failed one shows a toast and reloads what the daemon has.
 */
export async function updatePreference<T extends object>(preference: Preference<T>, change: Partial<T>): Promise<void> {
  const options = preferenceQueries.value(getQueryScope(), preference);
  const { queryKey } = options;
  try {
    const current = rendererQueryClient.getQueryData(queryKey) ?? (await rendererQueryClient.ensureQueryData(options));
    const value = { ...(rendererQueryClient.getQueryData(queryKey) ?? current), ...change };
    rendererQueryClient.setQueryData(queryKey, value);
    await rendererQueryClient
      .getMutationCache()
      .build(rendererQueryClient, {
        networkMode: "always",
        scope: { id: JSON.stringify(queryKey) },
        mutationFn: () => daemonClient.call("preferences.set", { scope: PREFERENCE_SCOPE, key: preference.key, value }),
      })
      .execute(undefined);
  } catch (error) {
    console.error("Failed to save preference", preference.key, error);
    showToast({ severity: "error", title: i18n.t("settings.saveFailed"), message: getErrorMessage(error) });
    await rendererQueryClient.resetQueries({ queryKey });
  }
}
