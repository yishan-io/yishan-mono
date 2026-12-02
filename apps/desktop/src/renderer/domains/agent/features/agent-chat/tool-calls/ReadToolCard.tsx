import { Box } from "@mui/material";
import { ToolLineRange } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { LuBookOpen } from "react-icons/lu";
import { SkillUsageMarker } from "../SkillUsageMarker";
import { DefaultToolCard } from "./DefaultToolCard";
import { buildReadSummary, extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

function getSkillName(readPath: string): string | null {
  const pathSegments = readPath.replace(/\\/g, "/").split("/").filter(Boolean);
  if (pathSegments.at(-1) !== "SKILL.md") {
    return null;
  }

  return pathSegments.at(-2) ?? "SKILL";
}

/** Renders the specialized read tool-call card. */
export function ReadToolCard(props: AgentToolCallCardProps) {
  const { toolCall, result = null, workspacePath, renderer, isError } = props;
  if (renderer.kind !== "read") {
    return <DefaultToolCard {...props} />;
  }
  const readPath = renderer.path;

  const readSummary = buildReadSummary(readPath, toolCall.arguments.offset, toolCall.arguments.limit, workspacePath);
  const skillName = getSkillName(readPath);
  const resultText = extractResultText(result);
  const pathSummary = (
    <ToolPathSummary
      icon={<LuBookOpen size={14} />}
      path={readSummary.pathLabel}
      suffix={readSummary.lineRange ? <ToolLineRange lineRange={readSummary.lineRange} /> : null}
      inlineSuffix
    />
  );

  return (
    <ToolCard
      isError={isError}
      summary={
        skillName ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <SkillUsageMarker skillName={skillName} />
            {pathSummary}
          </Box>
        ) : (
          pathSummary
        )
      }
    >
      <ToolOutput text={resultText} isError={isError} label="contents" />
    </ToolCard>
  );
}
