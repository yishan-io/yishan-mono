import { useQueryScope } from "@renderer/domains/session";
import type { Tag } from "@shared/contracts/generated/daemon";
import { useMutation, useQuery } from "@tanstack/react-query";
import { saveLocalTaskTemplates } from "../mutations/taskMutations";
import { localTaskQueries } from "../queries/localTaskQueries";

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

export function useSaveLocalTaskTemplates() {
  return useMutation({ mutationFn: saveLocalTaskTemplates });
}
