import { type QueryScope, getQueryScope, useQueryScope } from "@renderer/domains/session";
import { i18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { queryOptions, useQuery } from "@tanstack/react-query";

/**
 * The model a new chat starts with; `modelId` is Pi's exact id, including any slashes. The daemon keeps it,
 * so the sessions it opens itself (task runs, scheduled jobs) start with it too.
 */
export type DefaultModel = { provider: string; modelId: string };

function defaultModelQuery(scope: QueryScope) {
  return queryOptions({
    queryKey: [scope, "agent-default-model"],
    queryFn: async () => toDefaultModel(await daemonClient.call("agentSession.getDefaultModel")),
    networkMode: "always",
  });
}

function toDefaultModel(stored: DefaultModel): DefaultModel | null {
  return stored.provider && stored.modelId ? { provider: stored.provider, modelId: stored.modelId } : null;
}

/** The default model; undefined while it loads or when there is none. */
export function useDefaultModel(): DefaultModel | undefined {
  return useQuery(defaultModelQuery(useQueryScope()), rendererQueryClient).data ?? undefined;
}

/** Reads the default model from the daemon, for a chat about to start. */
export async function getDefaultModel(): Promise<DefaultModel | undefined> {
  return (await rendererQueryClient.fetchQuery(defaultModelQuery(getQueryScope()))) ?? undefined;
}

/** Makes a model the default; a failure shows a toast and keeps the old one. */
export async function setDefaultModel(model: DefaultModel): Promise<void> {
  const { queryKey } = defaultModelQuery(getQueryScope());
  try {
    const stored = await daemonClient.call("agentSession.setDefaultModel", model);
    rendererQueryClient.setQueryData(queryKey, toDefaultModel(stored));
  } catch (error) {
    console.error("Failed to save the default model", error);
    showToast({ severity: "error", title: i18n.t("settings.saveFailed"), message: getErrorMessage(error) });
  }
}
