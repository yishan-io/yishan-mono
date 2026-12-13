import { Box, Button, Typography } from "@mui/material";
import { LoadingLine } from "@renderer/ui/common/LoadingLine";
import type { SideQuestion, SideQuestionExchange } from "@yishan-io/core/daemon/generated";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { LuCornerDownLeft } from "react-icons/lu";
import { cancelSideQuestion, retrySideQuestion } from "../../../mutations/sideQuestionMutations";
import { composerInboxStore } from "../../../state/composerInboxStore";
import { AgentMarkdownContent } from "../transcript/AgentMarkdownContent";
import { toComposerText } from "./sideQuestions";
import { useSideQuestionAction } from "./useSideQuestionAction";

type Props = {
  item: SideQuestion;
  exchange: SideQuestionExchange;
  /** The title of the item already shows the first question. */
  isFirst: boolean;
  /** Only the last question of an item can be asked again. */
  isLast: boolean;
  cwd: string;
};

/** One question of a side question with its answer, or with why there is none. */
export function ExchangeView({ item, exchange, isFirst, isLast, cwd }: Props) {
  const { t } = useTranslation();
  const run = useSideQuestionAction();

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      {isFirst ? null : (
        <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {exchange.question}
        </Typography>
      )}
      {exchange.state === "running" ? (
        <>
          {exchange.answer ? (
            <AgentMarkdownContent content={exchange.answer} workspacePath={cwd} renderMode="streaming" />
          ) : null}
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
            <LoadingLine text={t("agentChat.sideQuestions.waiting")} />
            <Button size="small" onClick={() => run(() => cancelSideQuestion(item))}>
              {t("common.actions.cancel")}
            </Button>
          </Box>
        </>
      ) : exchange.state === "done" ? (
        <>
          <AgentMarkdownContent content={exchange.answer} workspacePath={cwd} />
          <Button
            size="small"
            startIcon={<LuCornerDownLeft size={14} />}
            onClick={() => composerInboxStore.getState().pushText(item.sessionId, toComposerText(item, exchange))}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("agentChat.sideQuestions.bringBack")}
          </Button>
        </>
      ) : (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
          <Typography
            variant="body2"
            color={exchange.state === "failed" ? "error" : "textSecondary"}
            sx={{ overflowWrap: "anywhere" }}
          >
            {describeNoAnswer(exchange, t)}
          </Typography>
          {isLast ? (
            <Button size="small" onClick={() => run(() => retrySideQuestion(item))}>
              {t("common.actions.retry")}
            </Button>
          ) : null}
        </Box>
      )}
    </Box>
  );
}

function describeNoAnswer({ state, failure, errorMessage }: SideQuestionExchange, t: TFunction): string {
  if (state === "cancelled") return t("agentChat.sideQuestions.cancelled");
  if (failure === "unsupported") return t("agentChat.sideQuestions.unsupported");
  if (failure === "interrupted") return t("agentChat.sideQuestions.interrupted");
  return t("agentChat.sideQuestions.failed", { message: errorMessage ?? "" });
}
