import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuFilePlus2, LuPencil } from "react-icons/lu";
import { ToolDiffStats } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  path: string;
  isEdit: boolean;
  stats: { added: number; removed: number } | null;
  /** The changes, rendered. */
  children?: ReactNode;
};

/** A file that was edited or written. */
export function DiffToolCard({ action, path, isEdit, stats, output, isError, children }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={isEdit ? <LuPencil size={14} /> : <LuFilePlus2 size={14} />}
          path={path}
          suffix={stats ? <ToolDiffStats stats={stats} highlight={isEdit} /> : null}
        />
      }
    >
      {children}
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.response")} />
    </ToolCard>
  );
}
