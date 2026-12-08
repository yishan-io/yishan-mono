import { queryOptions } from "@tanstack/react-query";

import { loadCurrentUser } from "@/auth/authActions";
import { ACCOUNT_QUERY_KEY } from "@/auth/queryKeys";

/** The signed-in user (`GET /me`). */
export const currentUserQueryOptions = queryOptions({
  queryKey: [...ACCOUNT_QUERY_KEY, "currentUser"],
  queryFn: loadCurrentUser,
});
