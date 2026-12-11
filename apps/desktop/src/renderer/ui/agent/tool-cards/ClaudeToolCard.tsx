import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { IconType } from "react-icons";
import { LuActivity, LuCircleStop, LuGlobe, LuSend, LuSparkles } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput, ToolSection, ToolText } from "../ToolSection";
import type { ToolResultProps } from "./types";

/** Each tool's icon, and the label of its call's detail. */
const TOOLS = {
  TaskStop: { icon: LuCircleStop, detailLabel: "arguments" },
  Skill: { icon: LuSparkles, detailLabel: "arguments" },
  WebSearch: { icon: LuGlobe, detailLabel: "arguments" },
  SendMessage: { icon: LuSend, detailLabel: "message" },
  Monitor: { icon: LuActivity, detailLabel: "command" },
} as const satisfies Record<string, { icon: IconType; detailLabel: string }>;

type Props = ToolResultProps & {
  tool: keyof typeof TOOLS;
  /** The action the call took, shown before what it acted on. */
  action?: string;
  /** What the call is about, such as the command stopped or the query. */
  subject: string;
  /** The rest of the call; empty when there is none. */
  detail: string;
  /** The output, rendered; its plain text is shown without it. */
  children?: ReactNode;
};

/** A call to one of Claude Code's own tools: what it did on one line, and on opening the rest of it. */
export function ClaudeToolCard({ tool, action, subject, detail, output, isError, children }: Props) {
  const { t } = useTranslation();
  const { icon: ToolIcon, detailLabel } = TOOLS[tool];

  return (
    <ToolCard
      isError={isError}
      expandable={detail !== "" || output !== ""}
      summary={(open) => <ToolPathSummary action={action} icon={<ToolIcon size={14} />} path={subject} wrap={open} />}
    >
      {detail ? (
        <ToolSection label={t(`agentChat.toolCard.labels.${detailLabel}`)}>
          <ToolText maxHeight={200}>{detail}</ToolText>
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError}>
        {children ? <Box sx={{ maxHeight: 320, overflowY: "auto" }}>{children}</Box> : null}
      </ToolOutput>
    </ToolCard>
  );
}
