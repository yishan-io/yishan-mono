import { Button, CircularProgress, ClickAwayListener, IconButton, Paper, Popper } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { COLOR_PRIMITIVES, type DesignTokenThemeMode } from "@yishan-io/design-tokens/v1";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentMessage } from "../../../chat/types";
import {
  type AgentChatUsageSummary,
  buildAgentChatUsageSummary,
  getAgentChatBilledTokenTotal,
  roundContextPercent,
} from "../../../chat/usageSummary";
import { agentChatStore } from "../../../state/agentChatStore";
import { type AgentChatUsageLedger, getAgentChatUsageLedgerTotal } from "../../../state/agentChatUsageLedger";
import { UsageDetails } from "./UsageDetails";
import { formatTokenCount } from "./formatTokenCount";

const EMPTY_MESSAGES: AgentMessage[] = [];
const CONTEXT_PROGRESS_SIZE_PX = 16;
const CONTEXT_PROGRESS_THICKNESS = 5;
type Props = {
  tabId: string;
  compactDisabled?: boolean;
  onCompact?: () => void;
};

/** Returns the inline summary color based on context utilization percentage. */
export function getUsageSummaryColor(contextPercent: number, themeMode: DesignTokenThemeMode = "dark"): string {
  if (contextPercent > 90) {
    return "error.dark";
  }

  if (contextPercent > 70) {
    return themeMode === "light" ? COLOR_PRIMITIVES.brand.amber700 : COLOR_PRIMITIVES.brand.amber300;
  }

  return "text.disabled";
}

/** Combines retained authoritative parent billing with live parent deltas and completed child usage. */
function composeAgentChatUsageSummary(
  usageSummary: AgentChatUsageSummary,
  usageLedger: AgentChatUsageLedger,
): AgentChatUsageSummary {
  const billedUsage = getAgentChatUsageLedgerTotal(usageLedger);
  const cacheableTokens = billedUsage.input + billedUsage.cacheRead;

  return {
    ...usageSummary,
    inputTokens: billedUsage.input,
    outputTokens: billedUsage.output,
    cacheReadTokens: billedUsage.cacheRead,
    cacheWriteTokens: billedUsage.cacheWrite,
    cacheRatePercent: cacheableTokens > 0 ? Math.round((billedUsage.cacheRead / cacheableTokens) * 100) : 0,
    totalSessionTokens: getAgentChatBilledTokenTotal(billedUsage),
    totalCostUsd: billedUsage.cost,
  };
}

/** Renders the live agent-chat context/cost summary without rerendering sibling controls. */
export function UsageSummary({ tabId, compactDisabled = true, onCompact }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const currentModel = agentChatStore((state) => state.sessionsByTabId[tabId]?.currentModel ?? null);
  const messages = agentChatStore((state) => state.sessionsByTabId[tabId]?.messages ?? EMPTY_MESSAGES);
  const streamingMessage = agentChatStore((state) => state.sessionsByTabId[tabId]?.streamingMessage ?? null);
  const sessionStats = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionStats ?? null);
  const usageLedger = agentChatStore((state) => state.sessionsByTabId[tabId]?.usageLedger ?? null);
  // sessionStats is nulled at turn start (invalidateAgentSessionStats), so during a turn
  // the ?? fallbacks below surface the live estimate built from messages + streamingMessage.
  // Once the turn settles, agent_settled refreshes the authoritative snapshot again.
  const usageSummary = useMemo(() => {
    const messagesForUsage = streamingMessage ? [...messages, streamingMessage] : messages;
    const derivedUsageSummary = buildAgentChatUsageSummary(messagesForUsage, currentModel);
    return derivedUsageSummary && usageLedger
      ? composeAgentChatUsageSummary(derivedUsageSummary, usageLedger)
      : derivedUsageSummary;
  }, [currentModel, messages, streamingMessage, usageLedger]);

  const details = useHoverOrClickPopper();

  if (!usageSummary) {
    return null;
  }

  const contextUsage = sessionStats?.contextUsage;
  const contextTokens = contextUsage?.tokens ?? usageSummary.contextTokens;
  const contextWindow = contextUsage?.contextWindow ?? usageSummary.contextWindow;
  const contextPercent = roundContextPercent(contextUsage?.percent ?? usageSummary.contextPercent);
  const isContextUsageUnknown = contextUsage?.tokens === null;
  const contextDisplayPercent =
    isContextUsageUnknown || !Number.isFinite(contextPercent) ? 0 : Math.min(100, Math.max(0, contextPercent));
  const contextTokensLabel = formatTokenCount(contextTokens);
  const contextWindowLabel = formatTokenCount(contextWindow);
  const contextTooltipLabel = isContextUsageUnknown
    ? `? / ${contextWindowLabel} (?)`
    : `${contextTokensLabel} / ${contextWindowLabel} (${contextPercent}%)`;
  const contextAriaLabel = t("agentChat.usageSummary.contextUsageButton", {
    usage: isContextUsageUnknown
      ? t("agentChat.usageSummary.contextUnknown", { contextWindow: contextWindowLabel })
      : t("agentChat.usageSummary.contextKnown", {
          contextPercent,
          contextTokens: contextTokensLabel,
          contextWindow: contextWindowLabel,
        }),
  });

  return (
    <>
      <IconButton
        ref={details.anchorRef}
        aria-expanded={details.open}
        aria-haspopup="dialog"
        aria-label={contextAriaLabel}
        onClick={details.toggle}
        onKeyDown={details.handleKeyDown}
        {...details.hoverHandlers}
        size="small"
        sx={{ p: 0.25 }}
      >
        <CircularProgress
          aria-hidden
          color="inherit"
          data-testid="context-usage-progress"
          enableTrackSlot
          size={CONTEXT_PROGRESS_SIZE_PX}
          thickness={CONTEXT_PROGRESS_THICKNESS}
          value={contextDisplayPercent}
          variant="determinate"
          sx={{
            "& .MuiCircularProgress-track": { color: "divider", opacity: 1 },
            color: getUsageSummaryColor(contextDisplayPercent, theme.palette.mode),
          }}
        />
      </IconButton>
      <Popper
        open={details.open}
        anchorEl={details.anchorRef.current}
        placement="top"
        role="presentation"
        modifiers={[{ name: "offset", options: { offset: [0, 6] } }]}
        sx={{ zIndex: (zTheme) => zTheme.zIndex.tooltip }}
      >
        <ClickAwayListener onClickAway={details.close}>
          <Paper
            // biome-ignore lint/a11y/useSemanticElements: a non-modal popover panel; a native <dialog> would not sit in the Popper.
            role="dialog"
            aria-label={t("agentChat.usageSummary.details")}
            elevation={8}
            onKeyDown={details.handleKeyDown}
            {...details.hoverHandlers}
            sx={{ p: 1.5 }}
          >
            <UsageDetails summary={usageSummary} contextLabel={contextTooltipLabel} />
            <Button size="small" disabled={compactDisabled || !onCompact} onClick={onCompact} sx={{ mt: 1 }}>
              {t("agentChat.composer.compact")}
            </Button>
          </Paper>
        </ClickAwayListener>
      </Popper>
    </>
  );
}

/** How long the details stay open after the pointer leaves, so it can cross the gap into them. */
const HOVER_CLOSE_DELAY_MS = 150;

/**
 * Open state for one details popper: open while the pointer is over the button or the popper, or after a click (so
 * the keyboard reaches it too) until Escape or a click elsewhere.
 */
function useHoverOrClickPopper() {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };

  // Clears a pending close when the composer unmounts; reads only the ref, so it needs no dependencies.
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const close = () => {
    cancelClose();
    setHovered(false);
    setPinned(false);
  };

  return {
    anchorRef,
    open: hovered || pinned,
    close,
    toggle: () => setPinned((value) => !value),
    handleKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      anchorRef.current?.focus();
    },
    hoverHandlers: {
      onMouseEnter: () => {
        cancelClose();
        setHovered(true);
      },
      onMouseLeave: () => {
        cancelClose();
        closeTimer.current = setTimeout(() => setHovered(false), HOVER_CLOSE_DELAY_MS);
      },
    },
  };
}
