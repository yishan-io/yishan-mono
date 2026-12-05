import { LuSquareTerminal } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  command: string;
};

/** A shell command and its output. */
export function BashToolCard({ action, command, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={(open) => (
        <ToolPathSummary action={action} icon={<LuSquareTerminal size={14} />} path={command} wrap={open} />
      )}
    >
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
