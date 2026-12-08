import { queryOptions } from "@tanstack/react-query";

import { loadCurrentUser } from "@/auth/authActions";

/** Query key root for everything that belongs to the signed-in account. */
export const ACCOUNT_QUERY_KEY = ["account"] as const;

/** The signed-in user (`GET /me`). */
export const currentUserQueryOptions = queryOptions({
  queryKey: [...ACCOUNT_QUERY_KEY, "currentUser"],
  queryFn: loadCurrentUser,
});
