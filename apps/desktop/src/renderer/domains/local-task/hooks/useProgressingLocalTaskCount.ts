import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { localTaskQueries } from "../queries/localTaskQueries";

/** The number of in-progress Local Tasks; 0 until it loads or when it fails. */
export function useProgressingLocalTaskCount(): number {
  return useQuery(localTaskQueries.progressingCount(useQueryScope())).data ?? 0;
}
