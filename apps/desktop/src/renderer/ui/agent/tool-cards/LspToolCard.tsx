import { useTranslation } from "react-i18next";
import { LuBug, LuHammer } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolBadge, ToolResultProps } from "./types";

type Props = ToolResultProps & {
  operation: "diagnostics" | "fix";
  label: string;
  badge: ToolBadge | null;
};

/** Language server diagnostics or a fix. */
export function LspToolCard({ operation, label, badge, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={operation === "diagnostics" ? <LuBug size={14} /> : <LuHammer size={14} />}
          path={label}
          suffix={badge ? <ToolSummaryBadge {...badge} /> : null}
        />
      }
    >
      <ToolOutput
        text={output}
        isError={isError}
        label={
          operation === "diagnostics"
            ? t("agentChat.toolCard.labels.diagnostics")
            : t("agentChat.toolCard.labels.fixResult")
        }
      />
    </ToolCard>
  );
}
