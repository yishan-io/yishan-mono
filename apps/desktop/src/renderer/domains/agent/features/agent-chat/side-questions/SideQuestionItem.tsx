import { Box, ButtonBase, CircularProgress, Typography } from "@mui/material";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import type { SideQuestion } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight, LuTrash2 } from "react-icons/lu";
import { deleteSideQuestion } from "../../../mutations/sideQuestionMutations";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { ExchangeView } from "./ExchangeView";
import { QuestionField } from "./QuestionField";
import { QuoteBlock } from "./QuoteBlock";
import { isWaiting, lastExchange } from "./sideQuestions";
import { useAskSideQuestion } from "./useAskSideQuestion";
import { useSideQuestionAction } from "./useSideQuestionAction";

type Props = {
  item: SideQuestion;
  isExpanded: boolean;
  cwd: string;
};

/** One side question: its title, and when expanded its quote, answers and a field for a follow-up. */
export function SideQuestionItem({ item, isExpanded, cwd }: Props) {
  const { t } = useTranslation();
  const ask = useAskSideQuestion(item.sessionId);
  const run = useSideQuestionAction();
  const question = item.exchanges[0]?.question;
  // Expanded, the quote stands below the title.
  const title = question || (isExpanded ? t("agentChat.sideQuestions.explain") : item.quote?.text);
  const hasFailed = lastExchange(item)?.state === "failed";

  return (
    <Box data-testid="side-question" sx={{ borderBottom: 1, borderColor: "divider", py: 1 }}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.5 }}>
        <ButtonBase
          aria-expanded={isExpanded}
          onClick={() => sideQuestionPanelStore.getState().setExpanded(item.sessionId, item.id, !isExpanded)}
          sx={{
            flex: 1,
            minWidth: 0,
            justifyContent: "flex-start",
            alignItems: "flex-start",
            gap: 0.5,
            textAlign: "left",
            borderRadius: 1,
          }}
        >
          <Box component="span" sx={{ display: "flex", flexShrink: 0, pt: 0.375, color: "text.secondary" }}>
            {isExpanded ? <LuChevronDown size={14} /> : <LuChevronRight size={14} />}
          </Box>
          <Typography
            variant="body2"
            noWrap={!isExpanded}
            sx={isExpanded ? { fontWeight: 600, whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}
          >
            {title}
          </Typography>
        </ButtonBase>
        {isWaiting(item) && !isExpanded ? <CircularProgress size={14} aria-hidden /> : null}
        {hasFailed && !isExpanded ? (
          <StatusBadge tone="error" label={t("agentChat.sideQuestions.failedBadge")} />
        ) : null}
        <RowActionsMenu
          items={[
            {
              key: "delete",
              label: t("agentChat.sideQuestions.delete"),
              icon: <LuTrash2 size={14} />,
              destructive: true,
              onClick: () => run(() => deleteSideQuestion(item)),
            },
          ]}
        />
      </Box>
      {isExpanded ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pt: 1, pl: 2.25 }}>
          {item.quote ? <QuoteBlock text={item.quote.text} /> : null}
          {item.exchanges.map((exchange, index) => (
            <ExchangeView
              key={exchange.id}
              item={item}
              exchange={exchange}
              isFirst={index === 0}
              isLast={index === item.exchanges.length - 1}
              cwd={cwd}
            />
          ))}
          {isWaiting(item) ? null : (
            <QuestionField
              placeholder={t("agentChat.sideQuestions.followUp")}
              onAsk={(question) => ask({ question, sideQuestionId: item.id })}
            />
          )}
        </Box>
      ) : null}
    </Box>
  );
}
