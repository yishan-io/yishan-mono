import { useTranslation } from "react-i18next";
import { LuFolderSearch, LuFolderX } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  operation: "find" | "close";
  workspaceId: string;
};

/** A workspace that was looked up or closed. */
export function WorkspaceToolCard({ action, operation, workspaceId, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={operation === "find" ? <LuFolderSearch size={14} /> : <LuFolderX size={14} />}
          path={workspaceId}
        />
      }
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.workspace")} />
    </ToolCard>
  );
}
