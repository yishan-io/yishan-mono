import { LuDatabase } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  title: string;
  scope: string;
  type: string | null;
};

/** A fact saved as a memory entry: its title, scope and type. */
export function MemorySaveToolCard({ action, title, scope, type, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={<LuDatabase size={14} />}
          path={title}
          suffix={
            <>
              <ToolSummaryBadge label={scope} color="secondary.main" />
              {type ? <ToolSummaryBadge label={type} color="info.main" /> : null}
            </>
          }
        />
      }
    >
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
