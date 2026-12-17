import { Box, ButtonBase, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight, LuLoaderCircle } from "react-icons/lu";
import { agentChatStore } from "../../../state/agentChatStore";
import { BackgroundCommandList } from "./BackgroundCommandList";
import { SubagentList } from "./SubagentList";

const SPIN_SX = {
  display: "inline-flex",
  color: "primary.main",
  animation: "running-work-spin 1s linear infinite",
  "@keyframes running-work-spin": {
    from: { transform: "rotate(0deg)" },
    to: { transform: "rotate(360deg)" },
  },
} as const;

/**
 * What runs beside the chat, above the composer: one faint line ("1 subagent · 2 commands running") that opens to
 * the subagents and background commands, each with Open or Stop. Nothing while nothing runs.
 */
export function RunningWork({ tabId, inset = 0 }: { tabId: string; inset?: number }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const subagents = agentChatStore((state) => state.sessionsByTabId[tabId]?.runningSubagents?.length ?? 0);
  const commands = agentChatStore(
    (state) =>
      Object.values(state.sessionsByTabId[tabId]?.backgroundCommands ?? {}).filter(
        (command) => command.status === "running",
      ).length,
  );
  if (subagents + commands === 0) return null;

  const parts = [
    subagents > 0 ? t("agentChat.running.subagents", { count: subagents }) : null,
    commands > 0 ? t("agentChat.running.commands", { count: commands }) : null,
  ].filter(Boolean);
  const summary = t("agentChat.running.summary", { what: parts.join(" · ") });

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, px: inset }}>
      <ButtonBase
        data-testid="running-work-summary"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        sx={{ alignSelf: "flex-start", gap: 0.75, px: 0.5, borderRadius: 1, color: "text.secondary" }}
      >
        <Box component="span" sx={SPIN_SX}>
          <LuLoaderCircle size={12} aria-hidden />
        </Box>
        <Typography sx={{ fontSize: 12 }}>{summary}</Typography>
        {open ? <LuChevronDown size={12} /> : <LuChevronRight size={12} />}
      </ButtonBase>
      {open ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, pl: 2 }}>
          <SubagentList tabId={tabId} />
          <BackgroundCommandList tabId={tabId} />
        </Box>
      ) : null}
    </Box>
  );
}
