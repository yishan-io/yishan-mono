import { useTranslation } from "react-i18next";
import { LuWrench } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** Whether the call loads tools by name or searches for them. */
  mode: "load" | "search";
  /** The tools loaded, or the keywords searched for. */
  subject: string;
};

/** A search for tools the agent can load, with the tools it found. */
export function ToolSearchToolCard({ mode, subject, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      expandable={output !== ""}
      summary={(open) => (
        <ToolPathSummary
          action={t(`agentChat.toolCard.actions.${mode === "load" ? "loadTools" : "searchTools"}`)}
          icon={<LuWrench size={14} />}
          path={subject}
          wrap={open}
        />
      )}
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.results")} />
    </ToolCard>
  );
}
