import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

type CustomizeAction = {
  /** Which row the action changes. */
  id: string;
  operation: string;
  run: () => Promise<unknown>;
  successKey: string;
};

/** Runs actions on one installed-items list, reloads the list after each, and reports the outcome as a toast. */
export function useCustomizeActions(listKey: QueryKey) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const reload = () => void queryClient.invalidateQueries({ queryKey: listKey });
  const mutation = useMutation({
    mutationFn: (action: CustomizeAction) => action.run(),
    onSuccess: (_result, action) => showToast({ severity: "success", message: t(action.successKey) }),
    onError: (error) => showToast({ severity: "error", message: getErrorMessage(error) }),
    onSettled: reload,
  });

  return {
    runAction: mutation.mutate,
    running: mutation.isPending ? mutation.variables : null,
    /** Reports a change a dialog already made, and reloads the list. */
    reportChange: (messageKey: string) => {
      showToast({ severity: "success", message: t(messageKey) });
      reload();
    },
  };
}
