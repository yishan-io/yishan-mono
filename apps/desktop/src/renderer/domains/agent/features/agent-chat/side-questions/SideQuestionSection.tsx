import { Box, Typography } from "@mui/material";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import type { SideQuestion } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuPanelRightClose, LuPlus } from "react-icons/lu";
import { selectSideQuestionPanel, sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { NewQuestion } from "./NewQuestion";
import { SideQuestionItem } from "./SideQuestionItem";

type Props = {
  sessionId: string;
  /** Newest first. */
  items: readonly SideQuestion[];
  cwd: string;
};

/** The chat's side questions, after the one being written. */
export function SideQuestionSection({ sessionId, items, cwd }: Props) {
  const { t } = useTranslation();
  const { draft, expanded } = sideQuestionPanelStore((state) => selectSideQuestionPanel(state, sessionId));
  const { startQuestion, close } = sideQuestionPanelStore.getState();

  return (
    <Box component="section" sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP, pl: 1.5, pr: 1, py: 0.5 }}>
        <Typography variant="overline" color="textSecondary" sx={{ flex: 1 }}>
          {t("agentChat.sideQuestions.title")}
        </Typography>
        <TooltipIconButton
          size="small"
          label={t("agentChat.sideQuestions.new")}
          onClick={() => startQuestion(sessionId)}
        >
          <LuPlus size={14} />
        </TooltipIconButton>
        <TooltipIconButton size="small" label={t("agentChat.sideQuestions.collapse")} onClick={() => close(sessionId)}>
          <LuPanelRightClose size={14} />
        </TooltipIconButton>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1.5 }}>
        {draft ? (
          // A new quote starts over, so its field takes the focus again.
          <NewQuestion key={draft.quote?.text} sessionId={sessionId} quote={draft.quote} />
        ) : null}
        {items.length === 0 && !draft ? <EmptyListText>{t("agentChat.sideQuestions.empty")}</EmptyListText> : null}
        {items.map((item, index) => (
          <SideQuestionItem key={item.id} item={item} isExpanded={expanded[item.id] ?? index === 0} cwd={cwd} />
        ))}
      </Box>
    </Box>
  );
}
