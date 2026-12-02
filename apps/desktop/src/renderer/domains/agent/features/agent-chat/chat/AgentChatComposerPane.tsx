import { Box } from "@mui/material";
import { type TabFocusRequest, useTabs } from "@renderer/app/contracts/tabs";
import { displaySettingsStore, keybindingSettingsStore } from "@renderer/domains/preferences";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AttachmentBlock } from "@renderer/ui/agent/AttachmentBlock";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getShortcutDisplayLabelById } from "../../../../../shortcuts/shortcutDisplay";
import { agentChatStore } from "../../../state/agentChatStore";
import { AgentChatComposerFooter } from "./AgentChatComposerFooter";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./AgentChatContentLayout";
import { AgentChatSubagentList } from "./AgentChatSubagentList";
import { RichComposer, type RichComposerHandle } from "./composer/RichComposer";
import { useAgentChatComposerDraft } from "./useAgentChatComposerDraft";
import { useAgentChatSlashCommands } from "./useAgentChatSlashCommands";

type AgentChatComposerPaneProps = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  isActive: boolean;
  isReadyForAutoFocus: boolean;
};

function AgentChatComposerPaneComponent({
  tabId,
  workspaceId,
  cwd,
  isActive,
  isReadyForAutoFocus,
}: AgentChatComposerPaneProps) {
  const { t } = useTranslation();
  const slashCommands = useAgentChatSlashCommands();
  const agentChatWidth = displaySettingsStore((state) => state.agentChatWidth);
  const isFixedWidth = agentChatWidth === "fixed";
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const compactionReason = agentChatStore((state) => state.sessionsByTabId[tabId]?.compactionReason ?? null);
  const customHotkeys = keybindingSettingsStore((state) => state.customHotkeys);
  const focusShortcutHint = useMemo(() => {
    const shortcutLabel = getShortcutDisplayLabelById(
      "focus-agent-chat-composer",
      getRendererPlatform(),
      customHotkeys,
    );
    return shortcutLabel ? t("agentChat.composer.focusShortcut", { shortcut: shortcutLabel }) : undefined;
  }, [customHotkeys, t]);
  const composerRef = useRef<RichComposerHandle | null>(null);

  const {
    draft,
    setDraft,
    attachments,
    isManualCompactPending,
    handleSubmit,
    handleFilesDrop,
    handleMentionFileSearch,
    handlePasteBlock,
    handleImagesPaste,
    handleAddFile,
    handleRemoveAttachment,
    handleCompact,
    handleSubmitButtonClick,
    handleVoiceText,
  } = useAgentChatComposerDraft({
    tabId,
    workspaceId,
    slashCommands,
  });

  const focusComposer = useCallback(() => {
    composerRef.current?.focus();
  }, []);

  const tabFocus = useTabs().focus;

  useEffect(() => {
    const handleFocusRequest = (requestedTabId: string, request: TabFocusRequest) => {
      if (request.target !== "agent-composer" || requestedTabId !== tabId) {
        return;
      }
      if (sessionState === "starting" || !isActive) {
        return;
      }

      if (request.kind === "auto" && !isReadyForAutoFocus) {
        return;
      }

      focusComposer();
      tabFocus.consume(tabId);
    };

    return tabFocus.subscribe(handleFocusRequest);
  }, [focusComposer, isActive, isReadyForAutoFocus, sessionState, tabFocus, tabId]);

  useEffect(() => {
    const request = tabFocus.get(tabId);
    const requestKind = request?.target === "agent-composer" ? request.kind : undefined;
    if (!requestKind || sessionState === "starting" || !isActive || (requestKind === "auto" && !isReadyForAutoFocus)) {
      return;
    }

    focusComposer();
    tabFocus.consume(tabId);
  }, [focusComposer, isActive, isReadyForAutoFocus, sessionState, tabFocus, tabId]);

  return (
    <Box
      sx={{
        border: isFixedWidth ? 1 : 0,
        borderTop: isFixedWidth ? 1 : 0,
        borderColor: "divider",
        borderRadius: isFixedWidth ? 2 : 0,
        p: 1,
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        ...(isFixedWidth
          ? {
              alignSelf: "center",
              maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
              width: "calc(100% - 32px)",
            }
          : { borderTop: 1, width: "100%" }),
      }}
    >
      <AgentChatSubagentList tabId={tabId} />
      <RichComposer
        ref={composerRef}
        placeholder="Type a message…"
        value={draft}
        onChange={setDraft}
        onSubmit={handleSubmit}
        disabled={
          sessionState === "starting" ||
          isManualCompactPending ||
          (sessionState === "compacting" && compactionReason === "manual")
        }
        slashCommands={slashCommands}
        focusShortcutHint={focusShortcutHint}
        allowEmptySubmit={attachments.length > 0}
        onFilesDrop={handleFilesDrop}
        onPasteBlock={handlePasteBlock}
        onImagesPaste={handleImagesPaste}
        fileMentionSearch={handleMentionFileSearch}
        onMentionFile={handleAddFile}
      />
      {attachments.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, px: 0.5 }}>
          {attachments.map((a) => (
            <AttachmentBlock key={a.id} attachment={a} onRemove={handleRemoveAttachment} />
          ))}
        </Box>
      )}
      <AgentChatComposerFooter
        tabId={tabId}
        workspaceId={workspaceId}
        cwd={cwd}
        hasContent={draft.trim().length > 0 || attachments.length > 0}
        isManualCompactPending={isManualCompactPending}
        onCompact={handleCompact}
        onSubmit={() => void handleSubmitButtonClick()}
        onVoiceText={handleVoiceText}
      />
    </Box>
  );
}

/** Renders the interactive agent chat composer and controls. */
export const AgentChatComposerPane = memo(AgentChatComposerPaneComponent);
AgentChatComposerPane.displayName = "AgentChatComposerPane";
