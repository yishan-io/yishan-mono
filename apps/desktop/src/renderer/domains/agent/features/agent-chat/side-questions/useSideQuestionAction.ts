import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback } from "react";

/** Runs a change of a side question and says when it fails. */
export function useSideQuestionAction() {
  return useCallback((action: () => Promise<void>) => {
    // fire-and-forget: the outcome arrives with the daemon's change event.
    void action().catch((error) => showToast({ severity: "error", message: getErrorMessage(error) }));
  }, []);
}
