import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { LocalTaskSetTemplatesParams, Tag } from "@shared/contracts/generated/daemon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { localTaskKeys, localTaskQueries } from "../queries/localTaskQueries";

const EMPTY_CATALOG: Tag[] = [];

/** The daemon-owned tag catalog; empty until it loads. */
export function useLocalTaskTagCatalog() {
  const query = useQuery(localTaskQueries.tagCatalog(useQueryScope()));
  return { ...query, catalog: query.data ?? EMPTY_CATALOG };
}

/** Task templates and the agent default template id. */
export function useLocalTaskTemplates() {
  return useQuery(localTaskQueries.templates(useQueryScope()));
}

/** Saves templates and stores the daemon's response as the cached template list. */
export function useSaveLocalTaskTemplates() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LocalTaskSetTemplatesParams) => daemonClient.call("localTask.setTemplates", input),
    onSuccess: (result) => queryClient.setQueryData(localTaskKeys.templates(scope), result),
  });
}
