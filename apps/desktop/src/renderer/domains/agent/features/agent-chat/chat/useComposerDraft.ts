import { daemonClient } from "@renderer/transport/daemon";
import type { ComposerAttachment } from "@renderer/ui/agent/AttachmentBlock";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { renameAgentSession } from "../../../agentSessionFlows";
import { compactAgent, sendAgentPrompt } from "../../../commands/agentChatCommands";
import { formatAgentSessionTitle } from "../../../skills/agentSkillText";
import { agentChatStore } from "../../../state/agentChatStore";
import type { RichComposerSlashCommand } from "./composer/RichComposer";
import type { DroppedFileEntry } from "./composer/RichComposer";
import { transformAgentChatPromptForSkills } from "./skillPromptTransform";

const MAX_FILE_MENTION_RESULTS = 50;

type Input = {
  tabId: string;
  workspaceId: string;
  slashCommands: RichComposerSlashCommand[];
};

/** Owns composer draft text, attachments, submit, and session-control actions. */
export function useComposerDraft(input: Input) {
  const { t } = useTranslation();
  const { tabId, workspaceId, slashCommands } = input;
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const pendingImageReads = useRef(new Map<string, FileReader>());
  const [isManualCompactPending, setIsManualCompactPending] = useState(false);

  useEffect(() => {
    const readers = pendingImageReads.current;
    return () => {
      const pending = [...readers.values()];
      readers.clear();
      for (const reader of pending) reader.abort();
    };
  }, []);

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
      if (!sessionId || (!prompt && attachments.length === 0) || pendingImageReads.current.size > 0) return false;
      if (attachments.some((a) => a.kind === "image" && !a.data)) return false;

      if (prompt && session.messages.length === 0 && !session.streamingMessage) {
        // The first prompt titles the chat unless the user already named it.
        void renameAgentSession(tabId, formatAgentSessionTitle(prompt), { byUser: false });
      }

      const nextMessage = await transformAgentChatPromptForSkills(prompt, slashCommands);

      const fileParts = attachments.filter((a) => a.kind === "file").map((a) => a.path);
      const pasteParts = attachments.filter((a) => a.kind === "paste").map((a) => a.content);
      const parts: string[] = [];
      if (fileParts.length > 0) parts.push(`Files:\n${fileParts.join("\n")}`);
      if (pasteParts.length > 0) parts.push(`Pasted content:\n${pasteParts.join("\n\n---\n\n")}`);
      const finalMessage =
        parts.length > 0 ? (nextMessage ? `${nextMessage}\n\n${parts.join("\n\n")}` : parts.join("\n\n")) : nextMessage;

      try {
        const images = attachments.flatMap((a) =>
          a.kind === "image" && a.data ? [{ type: "image" as const, data: a.data, mimeType: a.mimeType }] : [],
        );
        await sendAgentPrompt({ tabId, sessionId, message: finalMessage, ...(images.length ? { images } : {}) });
      } catch (error) {
        agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
        return false;
      }
      setAttachments((current) => current.filter((a) => !attachments.some((sent) => sent.id === a.id)));
      return true;
    },
    [attachments, slashCommands, tabId],
  );

  const handleAddFile = useCallback((path: string, isDirectory = false) => {
    setAttachments((prev) => {
      if (prev.some((attachment) => attachment.kind === "file" && attachment.path === path)) {
        return prev;
      }
      return [
        ...prev,
        {
          kind: "file" as const,
          id: generateId(),
          path,
          name: path.split(/[\\/]/).pop() ?? path,
          isDirectory,
        },
      ];
    });
  }, []);

  const handleFilesDrop = useCallback(
    (entries: DroppedFileEntry[]) => {
      for (const entry of entries) {
        handleAddFile(entry.path, entry.isDirectory);
      }
    },
    [handleAddFile],
  );

  const handleMentionFileSearch = useCallback(
    async (query: string) =>
      query
        ? daemonClient.call("file.search", {
            workspaceId,
            query,
            limit: MAX_FILE_MENTION_RESULTS,
            includeDirectories: true,
          })
        : [],
    [workspaceId],
  );

  const handlePasteBlock = useCallback((text: string) => {
    const lineCount = text.split("\n").filter((l) => l.trim()).length;
    setAttachments((prev) => [...prev, { kind: "paste" as const, id: generateId(), content: text, lineCount }]);
  }, []);

  const handleImagesPaste = useCallback(
    (files: File[]) => {
      for (const file of files) {
        const id = generateId();
        const reader = new FileReader();
        pendingImageReads.current.set(id, reader);
        setAttachments((prev) => [...prev, { kind: "image", id, name: file.name, mimeType: file.type }]);
        const finish = (data?: string, readError?: string) => {
          if (pendingImageReads.current.get(id) !== reader) return;
          pendingImageReads.current.delete(id);
          const error = data ? undefined : (readError ?? t("agentChat.attachment.readFailed", { name: file.name }));
          setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, data, error } : a)));
          if (error) agentChatStore.getState().setTurnError(tabId, error);
        };
        reader.onload = () => {
          const result = reader.result;
          finish(typeof result === "string" ? result.slice(result.indexOf(",") + 1) : undefined);
        };
        reader.onerror = () => finish();
        reader.onabort = () => finish();
        try {
          reader.readAsDataURL(file);
        } catch (error) {
          finish(undefined, getErrorMessage(error));
        }
      }
    },
    [tabId, t],
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    const reader = pendingImageReads.current.get(id);
    pendingImageReads.current.delete(id);
    reader?.abort();
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleCompact = useCallback(async () => {
    const sessionId = agentChatStore.getState().sessionsByTabId[tabId]?.sessionId;
    if (!sessionId || isManualCompactPending) return;

    setIsManualCompactPending(true);
    try {
      await compactAgent({ sessionId });
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
      setIsManualCompactPending(false);
    }
  }, [isManualCompactPending, tabId]);

  const handleSubmitButtonClick = useCallback(async () => {
    const nextDraft = draft.trim();
    if (!nextDraft && attachments.length === 0) return;
    const sent = await handleSubmit(nextDraft);
    if (sent) {
      setDraft("");
    }
  }, [attachments.length, draft, handleSubmit]);

  const handleVoiceText = useCallback((text: string) => {
    const normalizedText = text.trim();
    if (!normalizedText) {
      return;
    }

    setDraft((currentDraft) => {
      const separator =
        currentDraft.length === 0 || currentDraft.endsWith(" ") || currentDraft.endsWith("\n") ? "" : " ";
      return `${currentDraft}${separator}${normalizedText}`;
    });
  }, []);

  return {
    draft,
    setDraft,
    attachments,
    isManualCompactPending,
    handleSubmit,
    handleAddFile,
    handleFilesDrop,
    handleMentionFileSearch,
    handlePasteBlock,
    handleImagesPaste,
    handleRemoveAttachment,
    handleCompact,
    handleSubmitButtonClick,
    handleVoiceText,
  };
}
