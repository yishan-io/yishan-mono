import { daemonClient } from "@renderer/transport/daemon";
import type { FileSearchResult } from "@shared/contracts/generated/daemon";
import { useDeferredValue, useEffect, useState } from "react";

const MAX_RESULTS = 100;

/** The workspace files that match a query, best match first. */
export function useFileSearch(workspaceId: string, query: string): FileSearchResult[] {
  const [results, setResults] = useState<FileSearchResult[]>([]);
  const deferredQuery = useDeferredValue(query.trim());

  useEffect(() => {
    if (!deferredQuery || !workspaceId) {
      setResults([]);
      return;
    }

    let isStale = false;
    const apply = (nextResults: FileSearchResult[]) => {
      if (!isStale) setResults(nextResults);
    };
    daemonClient
      .call("file.search", { workspaceId, query: deferredQuery, limit: MAX_RESULTS })
      .then(apply, () => apply([]));
    return () => {
      isStale = true;
    };
  }, [deferredQuery, workspaceId]);

  return results;
}
