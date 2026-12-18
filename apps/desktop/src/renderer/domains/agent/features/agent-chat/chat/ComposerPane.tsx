import { Box } from "@mui/material";
import { type TabFocusRequest, useTabs } from "@renderer/app/contracts/tabs";
import { hotkeyPreference, useDisplayPreference } from "@renderer/domains/preferences";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AttachmentBlock } from "@renderer/ui/agent/AttachmentBlock";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getShortcutDisplayLabelById } from "../../../../../shortcuts/shortcutDisplay";
import { chatPreference } from "../../../queries/chatPreference";
import { agentChatStore } from "../../../state/agentChatStore";
import { ComposerFooter } from "./ComposerFooter";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";
import { RichComposer, type RichComposerHandle } from "./composer/RichComposer";
import { RunningWork } from "./RunningWork";
import { useMentionSubagents, useSlashCommands } from "./slashCommands";
import { useComposerDraft } from "./useComposerDraft";
import { useInboxFocus } from "./useInboxFocus";

type Props = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  isActive: boolean;
  isReadyForAutoFocus: boolean;
};

function ComposerPaneComponent({ tabId, workspaceId, isActive, isReadyForAutoFocus }: Props) {
  const { t } = useTranslation();
  const slashCommands = useSlashCommands(tabId);
  const mentionSubagents = useMentionSubagents(tabId);
  const { width } = useDisplayPreference(chatPreference);
  const isFixedWidth = width === "fixed";
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const compactionReason = agentChatStore((state) => state.sessionsByTabId[tabId]?.compactionReason ?? null);
  const promptSuggestion = agentChatStore((state) => state.sessionsByTabId[tabId]?.promptSuggestion ?? null);
  const { custom: customHotkeys } = useDisplayPreference(hotkeyPreference);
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
    addFile,
    addFiles,
    addPastedText,
    addImages,
    removeAttachment,
    isManualCompactPending,
    handleSubmit,
    handleCompact,
  } = useComposerDraft({
    tabId,
    slashCommands,
  });

  const focusComposer = useCallback(() => {
    composerRef.current?.focus();
  }, []);

  const tabFocus = useTabs().focus;
  const isDisabled =
    sessionState === "starting" ||
    isManualCompactPending ||
    (sessionState === "compacting" && compactionReason === "manual");
  useInboxFocus(tabId, composerRef, isActive && !isDisabled);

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
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        ...(isFixedWidth
          ? // The card floats: room under it, as at its sides.
            { alignSelf: "center", maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX, width: "calc(100% - 32px)", pb: 2 }
          : { width: "100%" }),
      }}
    >
      <RunningWork tabId={tabId} inset={isFixedWidth ? 0.5 : 1.5} />
      {/* One raised input surface: the text, its attachments, then a footer of faint text. */}
      <Box
        sx={{
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
          bgcolor: "background.paper",
          ...(isFixedWidth ? { border: 1, borderRadius: "12px" } : { borderTop: 1 }),
          // After the border shorthand, which would reset the color.
          borderColor: "divider",
        }}
      >
        <RichComposer
          ref={composerRef}
          placeholder={t("agentChat.composer.placeholder")}
          value={draft}
          onChange={setDraft}
          onSubmit={handleSubmit}
          disabled={isDisabled}
          slashCommands={slashCommands}
          focusShortcutHint={focusShortcutHint}
          allowEmptySubmit={attachments.length > 0}
          onFilesDrop={addFiles}
          onPasteBlock={addPastedText}
          onImagesPaste={addImages}
          mentionWorkspaceId={workspaceId}
          onMentionFile={addFile}
          mentionSubagents={mentionSubagents}
          suggestion={attachments.length > 0 ? null : promptSuggestion}
          suggestionHint={t("agentChat.composer.suggestionHint")}
        />
        {attachments.length > 0 && (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, px: 0.5 }}>
            {attachments.map((a) => (
              <AttachmentBlock key={a.id} attachment={a} onRemove={removeAttachment} />
            ))}
          </Box>
        )}
        <ComposerFooter
          tabId={tabId}
          hasContent={draft.trim().length > 0 || attachments.length > 0}
          isManualCompactPending={isManualCompactPending}
          onCompact={handleCompact}
          onSubmit={() => composerRef.current?.submit()}
        />
      </Box>
    </Box>
  );
}

/** Renders the interactive agent chat composer and controls. */
export const ComposerPane = memo(ComposerPaneComponent);
ComposerPane.displayName = "ComposerPane";
