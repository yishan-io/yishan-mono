import { useQueryScope } from "@renderer/domains/session";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useIsMutating, useMutationState } from "@tanstack/react-query";
import { localTaskKeys } from "../queries/localTaskQueries";

/**
 * Whether a Local Task write is running, and the error of the latest write
 * when it failed. A new write clears the shown error.
 */
export function useLocalTaskMutationState(): { isMutationLoading: boolean; mutationError: string | null } {
  const mutationKey = localTaskKeys.mutation(useQueryScope());
  const isMutationLoading = useIsMutating({ mutationKey }) > 0;
  const latestError = useMutationState({
    filters: { mutationKey },
    select: (mutation) => (mutation.state.status === "error" ? mutation.state.error : null),
  }).at(-1);
  return { isMutationLoading, mutationError: latestError ? getErrorMessage(latestError) : null };
}
