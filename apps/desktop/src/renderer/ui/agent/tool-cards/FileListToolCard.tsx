import { LuFolderOpen, LuFolderSearch } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  /** ls lists a directory; find looks for files by a glob pattern. */
  operation: "ls" | "find";
  /** The directory listed, or the pattern looked for. */
  title: string;
  /** The directory find searched in, when not the current one. */
  scope: string | null;
};

/** A directory listing or a file search, with the paths it returned. */
export function FileListToolCard({ action, operation, title, scope, output, isError }: Props) {
  const Icon = operation === "ls" ? LuFolderOpen : LuFolderSearch;
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={<Icon size={14} />}
          path={title}
          suffix={scope ? <ToolSummaryBadge label={scope} color="info.main" /> : null}
        />
      }
    >
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
