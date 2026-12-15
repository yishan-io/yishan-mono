import { Box, Button, TextField, Typography } from "@mui/material";
import { useTabs } from "@renderer/app/contracts/tabs";
import { useWorkspace } from "@renderer/domains/workspace";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuMessageCircleQuestion, LuTelescope } from "react-icons/lu";
import { askSideQuestion } from "../../mutations/sideQuestionMutations";
import type { AgentSession } from "../../state/agentSessionStore";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { sideQuestionPanelStore } from "../../state/sideQuestionPanelStore";
import { QuoteBlock } from "../agent-chat/side-questions/QuoteBlock";
import { useCanAskSideQuestions } from "../agent-chat/side-questions/sideQuestions";
import { lookDeeper } from "./lookDeeper";

type Props = {
  diffKey: string;
  workspaceId: string;
  quote: SideQuestionQuote;
  /** The chat the question goes to; none in a workspace without a chat. */
  asked: AgentSession | undefined;
};

/**
 * A question about lines of the diff being written. Ask sends it to the chat as
 * a side question; Look deeper opens a chat that reads the code, beside the diff.
 */
export function DiffQuestionDraft({ diffKey, workspaceId, quote, asked }: Props) {
  const { t } = useTranslation();
  const tabs = useTabs();
  const workspace = useWorkspace(workspaceId);
  const canAsk = useCanAskSideQuestions(asked?.id ?? "") && asked !== undefined;
  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);

  const handleAsk = async () => {
    if (!asked || isAsking) return;
    setIsAsking(true);
    try {
      const item = await askSideQuestion({ sessionId: asked.id, question: question.trim(), quote });
      sideQuestionPanelStore.getState().setExpanded(asked.id, item.id, true);
      diffQuestionStore.getState().discardQuestion(diffKey);
    } catch (error) {
      showToast({ severity: "error", title: t("agentChat.sideQuestions.askFailed"), message: getErrorMessage(error) });
    } finally {
      setIsAsking(false);
    }
  };

  const handleLookDeeper = () => {
    const cwd = asked?.cwd ?? workspace?.localPath;
    if (!cwd) return;
    const id = lookDeeper({ workspaceId, cwd, agent: asked?.agent, quote, question });
    tabs.openInOppositePane(id, diffKey);
    diffQuestionStore.getState().discardQuestion(diffKey);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canAsk) void handleAsk();
    else handleLookDeeper();
  };

  const placeholder = t(
    canAsk ? "agentChat.diffQuestions.askPlaceholder" : "agentChat.diffQuestions.deeperPlaceholder",
  );
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
      <QuoteBlock quote={quote} />
      <TextField
        multiline
        fullWidth
        autoFocus
        maxRows={8}
        value={question}
        placeholder={placeholder}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={handleKeyDown}
        slotProps={{ htmlInput: { "aria-label": placeholder } }}
      />
      {canAsk ? null : (
        <Typography variant="caption" color="textSecondary">
          {t(asked ? "agentChat.diffQuestions.cannotAsk" : "agentChat.diffQuestions.noChat")}
        </Typography>
      )}
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
        <Button size="small" startIcon={<LuTelescope size={14} />} onClick={handleLookDeeper}>
          {t("agentChat.diffQuestions.lookDeeper")}
        </Button>
        {canAsk ? (
          <Button
            size="small"
            variant="contained"
            color="primary"
            loading={isAsking}
            loadingPosition="start"
            startIcon={<LuMessageCircleQuestion size={14} />}
            onClick={() => void handleAsk()}
          >
            {t("common.actions.ask")}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
