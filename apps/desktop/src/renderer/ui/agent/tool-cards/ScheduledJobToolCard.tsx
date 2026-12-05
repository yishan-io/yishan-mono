import { LuCalendarClock } from "react-icons/lu";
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
  badges: ToolBadge[];
  args: [string, string][];
};

/** A scheduled job operation. */
export function ScheduledJobToolCard({ action, operation, label, badges, args, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summaryTestId="scheduled-job-tool-summary"
      expandable={args.length > 0 || !!output}
      summary={
        <ToolPathSummary
          action={action}
          icon={<LuCalendarClock size={14} />}
          path={label}
          suffix={badges.map((badge) => <ToolSummaryBadge key={badge.label} {...badge} />)}
        />
      }
    >
      {args.length > 0 ? (
        <ToolSection label={operation} testId="scheduled-job-tool-arguments">
          <ToolArguments entries={args} />
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
