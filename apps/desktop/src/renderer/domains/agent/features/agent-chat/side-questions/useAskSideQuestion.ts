import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { SideQuestionAskParams } from "@yishan-io/core/daemon/generated";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { askSideQuestion } from "../../../mutations/sideQuestionMutations";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";

/** Asks a side question of a chat and shows it in the panel. Resolves to whether it was asked. */
export function useAskSideQuestion(sessionId: string) {
  const { t } = useTranslation();
  return useCallback(
    async (ask: Omit<SideQuestionAskParams, "sessionId">): Promise<boolean> => {
      try {
        const asked = await askSideQuestion({ ...ask, sessionId });
        sideQuestionPanelStore.getState().showAsked(sessionId, asked.id);
        return true;
      } catch (error) {
        showToast({
          severity: "error",
          title: t("agentChat.sideQuestions.askFailed"),
          message: getErrorMessage(error),
        });
        return false;
      }
    },
    [sessionId, t],
  );
}
