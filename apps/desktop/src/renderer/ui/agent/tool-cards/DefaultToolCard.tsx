import { useTranslation } from "react-i18next";
import { LuWrench } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput, ToolSection, ToolText } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  name: string;
  /** The call's argument values in brief. */
  summary: string;
  /** Formatted arguments. */
  args: string;
};

/** Any tool call without a card of its own: its name, and on opening its arguments and result. */
export function DefaultToolCard({ name, summary, args, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={<ToolPathSummary action={name} icon={<LuWrench size={14} />} path={summary} wrap={false} />}
    >
      <ToolSection label={t("agentChat.toolCard.labels.arguments")}>
        <ToolText maxHeight={200}>{args}</ToolText>
      </ToolSection>
      <ToolOutput text={output} isError={isError} />
    </ToolCard>
  );
}
