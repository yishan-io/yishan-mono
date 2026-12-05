import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";
import { PiGraphLight } from "react-icons/pi";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  /** Which kind of lookup. */
  label: string;
  target: string | null;
  projectPath: string | null;
  badges: string[];
};

/** A code graph lookup. */
export function CodeGraphToolCard({ action, label, target, projectPath, badges, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summaryTestId="codegraph-tool-card"
      summary={
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, minWidth: 0, flex: 1 }}>
          <ToolPathSummary
            action={action}
            icon={<PiGraphLight size={14} />}
            path={target ?? `CodeGraph ${label}`}
            suffix={
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexShrink: 0 }}>
                <ToolSummaryBadge label={label} color="info.main" />
                {badges.map((badge) => (
                  <ToolSummaryBadge key={badge} label={badge} color="text.secondary" />
                ))}
              </Box>
            }
          />
          {projectPath ? (
            <Box data-testid="codegraph-project-path">
              <ToolPathSummary
                icon={<Box sx={{ width: 14 }} />}
                path={projectPath}
                suffix={<ToolSummaryBadge label={t("agentChat.toolCard.labels.project")} color="text.secondary" />}
              />
            </Box>
          ) : null}
        </Box>
      }
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.result")} />
    </ToolCard>
  );
}
