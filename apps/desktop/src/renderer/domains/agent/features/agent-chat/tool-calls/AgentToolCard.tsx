import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolRequestTabs } from "@renderer/ui/agent/ToolRequestTabs";
import { ToolOutput, ToolSection, ToolText } from "@renderer/ui/agent/ToolSection";
import { LuBot, LuPanelRightOpen } from "react-icons/lu";
import { DefaultToolCard } from "./DefaultToolCard";
import { extractResultText } from "./diff";
import { getAgentStatusBadgeColor } from "./statusColors";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized Agent delegation tool-call card. */
export function AgentToolCard(props: AgentToolCallCardProps) {
  const {
    renderer,
    isError,
    agentLabel,
    agentStatusLabel,
    navigationTarget,
    result = null,
    onOpenCompletedSubagent,
  } = props;
  const resultText = extractResultText(result);
  const agentName = agentLabel;
  const agentPrompt = renderer.kind === "agent" ? renderer.prompt : null;
  const agentStatus = agentStatusLabel;
  const canOpenCompletedSubagent = Boolean(navigationTarget && onOpenCompletedSubagent);

  if (renderer.kind !== "agent") return <DefaultToolCard {...props} />;

  return (
    <ToolCard
      isError={isError}
      summaryTestId="agent-tool-summary"
      summary={
        <>
          <Box component="span" aria-hidden sx={{ display: "inline-flex", alignItems: "center", opacity: 0.8 }}>
            <LuBot size={14} />
          </Box>
          <Typography variant="body2" sx={{ color: "warning.main", fontWeight: 600, flexShrink: 0 }}>
            {agentName}
          </Typography>
          <Typography
            variant="body2"
            noWrap
            sx={{
              color: "text.secondary",
              minWidth: 0,
              flex: 1,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {agentPrompt}
          </Typography>
          {agentStatus ? <ToolSummaryBadge label={agentStatus} color={getAgentStatusBadgeColor(agentStatus)} /> : null}
          {canOpenCompletedSubagent && navigationTarget ? (
            <Tooltip title="Open sub-agent detail" placement="top">
              <IconButton
                aria-label={`Open sub-agent ${agentName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  // fire-and-forget: navigation is owned by the caller.
                  void onOpenCompletedSubagent?.(navigationTarget);
                }}
                sx={{ p: 0.5 }}
              >
                <LuPanelRightOpen size={14} />
              </IconButton>
            </Tooltip>
          ) : null}
        </>
      }
    >
      <ToolRequestTabs
        requestLabel="Prompt"
        request={
          <ToolSection label="prompt" testId="agent-tool-prompt">
            <ToolText>{agentPrompt}</ToolText>
          </ToolSection>
        }
        response={
          resultText ? (
            <ToolOutput text={resultText} isError={isError} label="response" testId="agent-tool-response" />
          ) : null
        }
      />
    </ToolCard>
  );
}
