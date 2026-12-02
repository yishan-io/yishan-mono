import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { useMemo } from "react";
import { LuBug, LuHammer } from "react-icons/lu";
import { extractResultText } from "./diff";
import { getLspFixStatusColor, parseLspDiagnosticsSummary, parseLspFixSummary } from "./lsp";
import type { AgentToolCallCardProps } from "./summary";

/**
 * Renders the lsp_diagnostics and lsp_fix tool-call cards: a compact summary
 * (server + diagnostic totals or fix outcome) with the raw result text
 * expandable below.
 */
export function LspToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);
  const isDiagnostics = toolCall.name === "lsp_diagnostics";

  const summary = useMemo(
    () => (isDiagnostics ? buildDiagnosticsSummary(resultText) : buildFixSummary(resultText)),
    [isDiagnostics, resultText],
  );

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={isDiagnostics ? <LuBug size={14} /> : <LuHammer size={14} />}
          path={summary.label}
          suffix={summary.badge ? <ToolSummaryBadge label={summary.badge.label} color={summary.badge.color} /> : null}
        />
      }
    >
      <ToolOutput text={resultText} isError={isError} label={isDiagnostics ? "diagnostics" : "fix result"} />
    </ToolCard>
  );
}

/**
 * Builds the diagnostics card summary from the parsed result, falling back
 * to a generic label while the result is pending.
 */
function buildDiagnosticsSummary(resultText: string): {
  label: string;
  badge: { label: string; color: string } | null;
} {
  const parsed = parseLspDiagnosticsSummary(resultText);
  if (!parsed) {
    return { label: "diagnostics", badge: null };
  }

  const serverLabel = parsed.servers.length === 1 ? parsed.servers[0] : `${parsed.servers.length} servers`;
  const badge =
    parsed.totalDiagnostics === 0
      ? { label: "no diagnostics", color: "success.main" }
      : {
          label: `${parsed.totalDiagnostics} diagnostic${parsed.totalDiagnostics !== 1 ? "s" : ""} across ${parsed.totalFiles} file${parsed.totalFiles !== 1 ? "s" : ""}`,
          color: "warning.main",
        };
  return { label: `${serverLabel} diagnostics`, badge };
}

/**
 * Builds the fix card summary from the parsed result, falling back to a
 * generic label while the result is pending.
 */
function buildFixSummary(resultText: string): { label: string; badge: { label: string; color: string } | null } {
  const parsed = parseLspFixSummary(resultText);
  if (!parsed) {
    return { label: "fix", badge: null };
  }

  return {
    label: `${parsed.server} fix · ${parsed.path}`,
    badge: { label: parsed.status, color: getLspFixStatusColor(parsed.status) },
  };
}
