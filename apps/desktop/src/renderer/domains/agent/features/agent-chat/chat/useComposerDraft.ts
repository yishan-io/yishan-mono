import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type SlashCommand, expandSkillCommand, formatAgentSessionTitle } from "@yishan-io/core/agentChat";
import { useCallback, useEffect, useState } from "react";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { renameAgentSession } from "../../../runtime/agentSessions";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { composerInboxStore } from "../../../state/composerInboxStore";
import { useSideQuestionCommand } from "../side-questions/sideQuestionCommand";
import { useAttachments } from "./useAttachments";
import { useSubagentCommand } from "./useSubagentCommand";

type Input = {
  tabId: string;
  slashCommands: SlashCommand[];
};

/** Owns composer draft text, attachments, submit, and session-control actions. */
export function useComposerDraft(input: Input) {
  const { tabId, slashCommands } = input;
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const [draft, setDraft] = useState("");
  const { attachments, remove, ...attach } = useAttachments(tabId);
  const [isManualCompactPending, setIsManualCompactPending] = useState(false);
  const runSubagentCommand = useSubagentCommand(tabId);
  const runSideQuestionCommand = useSideQuestionCommand(tabId);

  // Text sent here from elsewhere (a side answer) goes after what is typed.
  const incomingText = composerInboxStore((state) => state.pendingText[tabId]);
  useEffect(() => {
    if (!incomingText) return;
    composerInboxStore.getState().clearText(tabId);
    setDraft((current) => [current.trimEnd(), ...incomingText].filter(Boolean).join("\n\n"));
  }, [incomingText, tabId]);

  useEffect(() => {
    if (sessionState !== "idle") {
      setIsManualCompactPending(false);
    }
  }, [sessionState]);

  const handleSubmit = useCallback(
    async (value: string): Promise<boolean> => {
      const prompt = value.trim();
      const session = agentChatStore.getState().sessionsByTabId[tabId];
      const sessionId = session?.sessionId;
      if (!sessionId || (!prompt && attachments.length === 0)) return false;
      // An image that is still read, or could not be, must not be dropped silently.
      if (attachments.some((a) => a.kind === "image" && !a.data)) return false;
      const sideQuestionResult = await runSideQuestionCommand(prompt);
      if (sideQuestionResult !== null) return sideQuestionResult;
      // Claude Code runs its own commands and mentions, so a Claude chat sends the prompt as typed.
      const isClaude = agentSessionStore.getState().sessions[tabId]?.agent === "claude";
      const commandResult = isClaude ? null : await runSubagentCommand(prompt);
      if (commandResult !== null) return commandResult;

      if (prompt && session.messages.length === 0 && !session.streamingMessage) {
        // The first prompt titles the chat unless the user already named it.
        void renameAgentSession(tabId, formatAgentSessionTitle(prompt), { byUser: false });
      }

      const nextMessage = isClaude ? prompt : expandSkillCommand(prompt, slashCommands);

      const fileParts = attachments.filter((a) => a.kind === "file").map((a) => a.path);
      const pasteParts = attachments.filter((a) => a.kind === "paste").map((a) => a.content);
      const elementParts = attachments.filter((a) => a.kind === "element").map((a) => a.content);
      const parts: string[] = [];
      if (fileParts.length > 0) parts.push(`Files:\n${fileParts.join("\n")}`);
      if (pasteParts.length > 0) parts.push(`Pasted content:\n${pasteParts.join("\n\n---\n\n")}`);
      if (elementParts.length > 0) parts.push(`Page elements:\n${elementParts.join("\n\n---\n\n")}`);
      const finalMessage =
        parts.length > 0 ? (nextMessage ? `${nextMessage}\n\n${parts.join("\n\n")}` : parts.join("\n\n")) : nextMessage;

      try {
        const images = attachments.flatMap((a) =>
          a.kind === "image" && a.data ? [{ type: "image" as const, data: a.data, mimeType: a.mimeType }] : [],
        );
        await getAgentChatBackend(tabId).sendPrompt(sessionId, finalMessage, images);
      } catch (error) {
        agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
        return false;
      }
      for (const sent of attachments) remove(sent.id);
      return true;
    },
    [attachments, remove, runSideQuestionCommand, runSubagentCommand, slashCommands, tabId],
  );

  const handleCompact = useCallback(async () => {
    const sessionId = agentChatStore.getState().sessionsByTabId[tabId]?.sessionId;
    if (!sessionId || isManualCompactPending) return;

    setIsManualCompactPending(true);
    try {
      await getAgentChatBackend(tabId).compact(sessionId);
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
      setIsManualCompactPending(false);
    }
  }, [isManualCompactPending, tabId]);

  return {
    draft,
    setDraft,
    attachments,
    addFile: attach.addFile,
    addFiles: attach.addFiles,
    addPastedText: attach.addPastedText,
    addImages: attach.addImages,
    removeAttachment: remove,
    isManualCompactPending,
    handleSubmit,
    handleCompact,
  };
}
