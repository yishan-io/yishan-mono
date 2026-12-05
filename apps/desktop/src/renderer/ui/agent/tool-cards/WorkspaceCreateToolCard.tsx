import { useTranslation } from "react-i18next";
import { LuFolderPlus } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolRequestTabs } from "../ToolRequestTabs";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolBadge, ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  label: string;
  badges: ToolBadge[];
  args: [string, string][];
};

/** A workspace that was created. */
export function WorkspaceCreateToolCard({ action, label, badges, args, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          action={action}
          icon={<LuFolderPlus size={14} />}
          path={label}
          suffix={badges.map((badge) => <ToolSummaryBadge key={badge.color} {...badge} />)}
        />
      }
    >
      <ToolRequestTabs
        requestLabel={t("agentChat.toolCard.argumentsTab")}
        request={
          <ToolSection label={t("agentChat.toolCard.labels.arguments")} testId="ws-create-arguments">
            <ToolArguments entries={args} />
          </ToolSection>
        }
        response={
          output ? (
            <ToolOutput
              text={output}
              isError={isError}
              label={t("agentChat.toolCard.labels.response")}
              testId="ws-create-response"
            />
          ) : null
        }
      />
    </ToolCard>
  );
}
