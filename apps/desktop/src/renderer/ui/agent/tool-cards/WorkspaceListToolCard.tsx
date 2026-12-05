import { useTranslation } from "react-i18next";
import { LuLayoutGrid } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  label: string;
  projectId: string | null;
};

/** The workspaces that were listed. */
export function WorkspaceListToolCard({ action, label, projectId, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={<LuLayoutGrid size={14} />}
          path={label}
          suffix={projectId ? <ToolSummaryBadge label={projectId} color="primary.main" /> : null}
        />
      }
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.workspaces")} />
    </ToolCard>
  );
}
