import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type CustomizeAction = {
  /** Which row the action changes. */
  id: string;
  operation: string;
  run: () => Promise<unknown>;
  successKey: string;
};

/** Runs actions on one installed-items list, reloads the list after each, and reports the outcome as a notice. */
export function useCustomizeActions(listKey: QueryKey) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const reload = () => void queryClient.invalidateQueries({ queryKey: listKey });
  const mutation = useMutation({
    mutationFn: (action: CustomizeAction) => action.run(),
    onSuccess: (_result, action) => setNotice(t(action.successKey)),
    onError: (error) => setNotice(getErrorMessage(error)),
    onSettled: reload,
  });

  return {
    runAction: mutation.mutate,
    running: mutation.isPending ? mutation.variables : null,
    notice,
    clearNotice: () => setNotice(null),
    /** Reports a change a dialog already made, and reloads the list. */
    reportChange: (messageKey: string) => {
      setNotice(t(messageKey));
      reload();
    },
  };
}
