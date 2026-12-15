import { MenuItem, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import type { AgentSession } from "../../state/agentSessionStore";
import { diffQuestionStore } from "../../state/diffQuestionStore";

type Props = {
  diffKey: string;
  chats: AgentSession[];
  asked: AgentSession;
};

/** Which chat of the workspace the diff's questions go to. */
export function ChatPicker({ diffKey, chats, asked }: Props) {
  const { t } = useTranslation();
  return (
    <FormField label={t("agentChat.diffQuestions.askedChat")} help={t("agentChat.diffQuestions.notAReview")}>
      {({ labelId }) => (
        <TextField
          select
          fullWidth
          value={asked.id}
          slotProps={{ select: { labelId } }}
          onChange={(event) => diffQuestionStore.getState().chooseChat(diffKey, event.target.value)}
        >
          {chats.map((chat) => (
            <MenuItem key={chat.id} value={chat.id}>
              {t(chat.agent === "claude" ? "agentChat.diffQuestions.claudeChat" : "agentChat.diffQuestions.ysChat", {
                title: chat.title,
              })}
            </MenuItem>
          ))}
        </TextField>
      )}
    </FormField>
  );
}
