import { LuSquareTerminal } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  command: string;
};

/** A shell command and its output. */
export function BashToolCard({ command, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={(open) => <ToolPathSummary icon={<LuSquareTerminal size={14} />} path={command} wrap={open} />}
    >
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
