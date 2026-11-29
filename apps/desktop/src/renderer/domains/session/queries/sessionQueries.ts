import { listOrganizations } from "@renderer/domains/organization";
import { queryOptions } from "@tanstack/react-query";
import { getCurrentUser } from "../api/sessionApi";

export const sessionKeys = {
  bootstrap: () => ["session-bootstrap"] as const,
};

export const sessionQueries = {
  /** The signed-in user and their organizations, loaded together at startup. */
  bootstrap: () =>
    queryOptions({
      queryKey: sessionKeys.bootstrap(),
      queryFn: async () => {
        const [currentUser, organizations] = await Promise.all([getCurrentUser(), listOrganizations()]);
        return { currentUser, organizations };
      },
      staleTime: 30_000,
      retry: false,
    }),
};
