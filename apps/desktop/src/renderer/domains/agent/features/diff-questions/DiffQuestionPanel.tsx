import { Box, Typography } from "@mui/material";
import type { DiffQuestionTarget } from "@renderer/app/contracts/diffQuestions";
import { useQueryScope } from "@renderer/domains/session";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useQuery } from "@tanstack/react-query";
import type { SideQuestion } from "@yishan-io/core/daemon/generated";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";
import { sideQuestionQueries } from "../../queries/sideQuestionQueries";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { selectSideQuestionPanel, sideQuestionPanelStore } from "../../state/sideQuestionPanelStore";
import { SidePanel } from "../agent-chat/side-questions/SidePanel";
import { SideQuestionItem } from "../agent-chat/side-questions/SideQuestionItem";
import { ChatPicker } from "./ChatPicker";
import { DiffQuestionDraft } from "./DiffQuestionDraft";
import { useAskedChat } from "./useAskedChat";

const NO_ITEMS: SideQuestion[] = [];

/**
 * The questions about a diff, at its right: the one being written, and the
 * asked chat's earlier questions about lines of a diff. They are that chat's
 * side questions, so its own panel lists them too.
 */
export function DiffQuestionPanel({ diffKey, workspaceId }: DiffQuestionTarget) {
  const { t } = useTranslation();
  const panel = diffQuestionStore((state) => state.panels[diffKey]);
  const { chats, asked } = useAskedChat(workspaceId, panel?.chosenSessionId);
  const scope = useQueryScope();
  const { data: items = NO_ITEMS } = useQuery({
    ...sideQuestionQueries.list(scope, asked?.id ?? ""),
    enabled: Boolean(panel?.isOpen && asked),
  });
  const codeItems = useMemo(() => items.filter((item) => item.quote?.file), [items]);
  const expanded = sideQuestionPanelStore((state) => selectSideQuestionPanel(state, asked?.id ?? "").expanded);
  if (!panel?.isOpen) return null;
  const close = () => diffQuestionStore.getState().close(diffKey);

  return (
    <SidePanel onClose={close}>
      <Box component="section" sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <Box sx={{ display: "flex", alignItems: "center", pl: 1.5, pr: 1, py: 0.5 }}>
          <Typography variant="overline" color="textSecondary" sx={{ flex: 1 }}>
            {t("agentChat.diffQuestions.title")}
          </Typography>
          <TooltipIconButton size="small" label={t("common.actions.close")} onClick={close}>
            <LuX size={14} />
          </TooltipIconButton>
        </Box>
        <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1.5 }}>
          {asked ? <ChatPicker diffKey={diffKey} chats={chats} asked={asked} /> : null}
          {panel.draft ? (
            // A new quote starts over, so its field takes the focus again.
            <DiffQuestionDraft
              key={panel.draft.text}
              diffKey={diffKey}
              workspaceId={workspaceId}
              quote={panel.draft}
              asked={asked}
            />
          ) : null}
          {codeItems.length === 0 && !panel.draft ? (
            <EmptyListText>{t("agentChat.diffQuestions.empty")}</EmptyListText>
          ) : null}
          {asked
            ? codeItems.map((item, index) => (
                <SideQuestionItem
                  key={item.id}
                  item={item}
                  isExpanded={expanded[item.id] ?? index === 0}
                  cwd={asked.cwd}
                />
              ))
            : null}
        </Box>
      </Box>
    </SidePanel>
  );
}
