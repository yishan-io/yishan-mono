import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { mentionQueries } from "../../../../queries/mentionQueries";

const DEBOUNCE_MS = 120;

/** The workspace's files and folders that match a mention; nothing without a query. */
export function useFileMentions(workspaceId: string | undefined, query: string) {
  const scope = useQueryScope();
  const [settledQuery, setSettledQuery] = useState("");

  useEffect(() => {
    const timeoutId = setTimeout(() => setSettledQuery(query), DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
  }, [query]);

  // Results of an earlier query are never shown, so they cannot be picked by mistake.
  const isSettled = query === settledQuery;
  const { data, isPending, isError } = useQuery({
    ...mentionQueries.files(scope, workspaceId ?? "", query),
    enabled: Boolean(workspaceId && query) && isSettled,
  });

  return {
    files: query && isSettled ? (data ?? []) : [],
    isSearching: Boolean(query) && (!isSettled || isPending),
    hasError: isSettled && isError,
  };
}
