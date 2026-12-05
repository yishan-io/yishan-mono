import { LuListChecks } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolBadge, ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  operation: string;
  label: string;
  badge?: ToolBadge;
  args: [string, string][];
};

/** A local task operation. */
export function TaskToolCard({ action, operation, label, badge, args, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summaryTestId="task-tool-summary"
      expandable={args.length > 0 || !!output}
      summary={
        <ToolPathSummary
          action={action}
          icon={<LuListChecks size={14} />}
          path={label}
          suffix={badge ? <ToolSummaryBadge {...badge} /> : null}
        />
      }
    >
      {args.length > 0 ? (
        <ToolSection label={operation} testId="task-tool-arguments">
          <ToolArguments entries={args} />
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
