import { ACCOUNT_QUERY_KEY } from "@/auth/queryKeys";

/** The user's computers from the relay. */
export const nodesQueryKey = [...ACCOUNT_QUERY_KEY, "nodes"] as const;

/** The computer chosen last time (local storage). */
export const lastNodeQueryKey = ["lastNode"] as const;
