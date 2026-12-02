import type { ReactNode } from "react";
import { LuFilePlus2, LuPencil } from "react-icons/lu";
import { ToolDiffStats } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  path: string;
  isEdit: boolean;
  stats: { added: number; removed: number } | null;
  /** The changes, rendered. */
  children?: ReactNode;
};

/** A file that was edited or written. */
export function DiffToolCard({ path, isEdit, stats, output, isError, children }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={isEdit ? <LuPencil size={14} /> : <LuFilePlus2 size={14} />}
          path={path}
          suffix={stats ? <ToolDiffStats stats={stats} highlight={isEdit} /> : null}
        />
      }
    >
      {children}
      <ToolOutput text={output} isError={isError} label="response" />
    </ToolCard>
  );
}
