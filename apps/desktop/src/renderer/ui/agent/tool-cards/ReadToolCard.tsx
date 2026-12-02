import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuBookOpen } from "react-icons/lu";
import { SkillUsageMarker } from "../SkillUsageMarker";
import { ToolLineRange } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  path: string;
  lineRange: string | null;
  /** Set when the file is a skill's instructions. */
  skillName: string | null;
};

/** A file that was read. */
export function ReadToolCard({ path, lineRange, skillName, output, isError }: Props) {
  const { t } = useTranslation();

  const pathSummary = (
    <ToolPathSummary
      icon={<LuBookOpen size={14} />}
      path={path}
      suffix={lineRange ? <ToolLineRange lineRange={lineRange} /> : null}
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
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.contents")} />
    </ToolCard>
  );
}
