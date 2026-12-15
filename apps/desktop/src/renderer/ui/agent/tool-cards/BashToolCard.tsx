import type { BackgroundCommandState } from "@yishan-io/core/agentChat";
import { useTranslation } from "react-i18next";
import { LuSquareTerminal } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  command: string;
  /** Set when the command went to the background: how it is doing, and how it ended. */
  background?: BackgroundCommandState;
};

const BACKGROUND_COLORS: Record<BackgroundCommandState["status"], string> = {
  running: "info.main",
  completed: "success.main",
  failed: "error.main",
  stopped: "warning.main",
};

/** A shell command and its output; a command in the background also shows how it is doing. */
export function BashToolCard({ action, command, output, isError, background }: Props) {
  const { t } = useTranslation();
  const badge = background ? (
    <ToolSummaryBadge
      label={t(`agentChat.toolCard.background.${background.status}`)}
      color={BACKGROUND_COLORS[background.status]}
    />
  ) : null;
  return (
    <ToolCard
      isError={isError}
      summary={(open) => (
        <ToolPathSummary
          action={action}
          icon={<LuSquareTerminal size={14} />}
          path={command}
          wrap={open}
          suffix={badge}
        />
      )}
    >
      <ToolOutput text={output} isError={isError} />
      {background?.summary ? (
        <ToolOutput
          text={background.summary}
          isError={background.status === "failed"}
          label={t("agentChat.toolCard.labels.backgroundEnd")}
        />
      ) : null}
    </ToolCard>
  );
}
