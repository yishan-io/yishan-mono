import { useTranslation } from "react-i18next";
import { LuBookOpen } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  slug: string;
  scope: string;
  /** The entry's title once the read returned it. */
  title: string | null;
};

/** A memory entry that was read. */
export function MemoryReadToolCard({ slug, scope, title, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuBookOpen size={14} />}
          path={title ?? slug}
          suffix={<ToolSummaryBadge label={scope} color="secondary.main" />}
        />
      }
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.contents")} />
    </ToolCard>
  );
}
