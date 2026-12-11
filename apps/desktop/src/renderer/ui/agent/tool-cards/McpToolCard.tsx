import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuPlug } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The name of the MCP server the tool belongs to. */
  server: string;
  /** The tool's name as words. */
  action: string;
  /** The call's argument values in brief. */
  target: string;
  entries: [string, string][];
};

/** A call to an MCP server's tool: its server, what it did and to what, and on opening its arguments and result. */
export function McpToolCard({ server, action, target, entries, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summaryTestId="mcp-tool-card"
      summary={
        <ToolPathSummary action={`${server} · ${action}`} icon={<LuPlug size={14} />} path={target} wrap={false} />
      }
    >
      {entries.length > 0 ? (
        <ToolSection label={t("agentChat.toolCard.labels.arguments")}>
          <Box sx={{ maxHeight: 200, overflowY: "auto" }}>
            <ToolArguments entries={entries} />
          </Box>
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
