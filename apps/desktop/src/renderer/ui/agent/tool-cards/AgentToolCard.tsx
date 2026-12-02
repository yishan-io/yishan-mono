import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { LuBot, LuPanelRightOpen } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolRequestTabs } from "../ToolRequestTabs";
import { ToolOutput, ToolSection, ToolText } from "../ToolSection";
import { getAgentStatusBadgeColor } from "./statusColors";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  agentName?: string;
  prompt: string;
  status?: string;
  /** Opens the agent's own session, when it has one to show. */
  onOpen?: () => void;
};

/** A task delegated to another agent. */
export function AgentToolCard({ agentName, prompt, status, output, isError, onOpen }: Props) {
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
            {prompt}
          </Typography>
          {status ? <ToolSummaryBadge label={status} color={getAgentStatusBadgeColor(status)} /> : null}
          {onOpen ? (
            <Tooltip title="Open sub-agent detail" placement="top">
              <IconButton
                aria-label={`Open sub-agent ${agentName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen();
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
            <ToolText>{prompt}</ToolText>
          </ToolSection>
        }
        response={
          output ? <ToolOutput text={output} isError={isError} label="response" testId="agent-tool-response" /> : null
        }
      />
    </ToolCard>
  );
}
