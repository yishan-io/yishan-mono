import { queryOptions } from "@tanstack/react-query";

import { runAuthorized } from "@/auth/authActions";
import { lastNodeStorage } from "@/nodes/lastNodeStorage";
import { nodesApi } from "@/nodes/nodesClient";
import { lastNodeQueryKey, nodesQueryKey } from "@/nodes/queryKeys";

/** How often the picker refreshes the online status of the computers. */
const NODES_REFETCH_INTERVAL_MS = 15_000;

/** The user's computers with their online status (`GET /api/v1/me/nodes`). */
export const nodesQueryOptions = queryOptions({
  queryKey: nodesQueryKey,
  queryFn: () => runAuthorized((accessToken) => nodesApi.listNodes(accessToken)),
  refetchInterval: NODES_REFETCH_INTERVAL_MS,
});

/** The computer chosen last time, or null. */
export const lastNodeQueryOptions = queryOptions({
  queryKey: lastNodeQueryKey,
  queryFn: () => lastNodeStorage.load(),
});
