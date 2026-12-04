import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { queryOptions } from "@tanstack/react-query";

/** The visited pages by host. The renderer keeps the list current itself after loading it (addHistoryEntry). */
export const browserHistoryQuery = queryOptions({
  queryKey: ["browser-history"],
  queryFn: () => getDesktopHostBridge().history.load(),
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
});
