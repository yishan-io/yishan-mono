import { LuFolderPlus } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolRequestTabs } from "../ToolRequestTabs";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolBadge, ToolResultProps } from "./types";

type Props = ToolResultProps & {
  label: string;
  badges: ToolBadge[];
  args: [string, string][];
};

/** A workspace that was created. */
export function WorkspaceCreateToolCard({ label, badges, args, output, isError }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuFolderPlus size={14} />}
          path={label}
          suffix={badges.map((badge) => <ToolSummaryBadge key={badge.color} {...badge} />)}
        />
      }
    >
      <ToolRequestTabs
        requestLabel="Arguments"
        request={
          <ToolSection label="arguments" testId="ws-create-arguments">
            <ToolArguments entries={args} />
          </ToolSection>
        }
        response={
          output ? <ToolOutput text={output} isError={isError} label="response" testId="ws-create-response" /> : null
        }
      />
    </ToolCard>
  );
}
