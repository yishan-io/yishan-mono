import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";
import { TbPlug, TbPointer } from "react-icons/tb";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The MCP server the tool belongs to. */
  server: string;
  /** The tool's name as words. */
  action: string;
  /** The call's argument values in brief. */
  target: string;
  entries: [string, string][];
  /** True for a tool that acts on the user's desktop. */
  actsOnDesktop: boolean;
};

/** A call to an MCP server's tool: what it did and to what, its server, and on opening its arguments and result. */
export function McpToolCard({ server, action, target, entries, actsOnDesktop, output, isError }: Props) {
  const { t } = useTranslation();
  const icon = actsOnDesktop ? <TbPointer size={14} /> : <TbPlug size={14} />;

  return (
    <ToolCard
      isError={isError}
      summaryTestId="mcp-tool-card"
      summary={
        <ToolPathSummary
          action={action}
          icon={icon}
          path={target}
          wrap={false}
          suffix={
            <Box sx={{ flexShrink: 0 }}>
              <ToolSummaryBadge label={server} color="text.secondary" />
            </Box>
          }
        />
      }
    >
      {entries.length > 0 ? (
        <ToolSection label={t("agentChat.toolCard.labels.arguments")}>
          <ToolArguments entries={entries} />
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
