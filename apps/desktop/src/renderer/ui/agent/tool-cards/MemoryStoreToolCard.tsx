import { LuDatabase } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  fileName: string;
  section: string | null;
};

/** An entry stored in memory. */
export function MemoryStoreToolCard({ fileName, section, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuDatabase size={14} />}
          path={fileName}
          suffix={section ? <ToolSummaryBadge label={section} color="secondary.main" /> : null}
        />
      }
    >
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
