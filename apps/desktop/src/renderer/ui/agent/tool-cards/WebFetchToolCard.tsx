import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TbWorldSearch } from "react-icons/tb";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  /** The action the call took, shown before what it acted on. */
  action?: string;
  label: string;
  /** The fetched content, rendered. */
  children: ReactNode;
};

/** Fetched web pages. */
export function WebFetchToolCard({ action, label, output, isError, children }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={<ToolPathSummary action={action} icon={<TbWorldSearch size={14} />} path={label} />}
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.fetchedContent")}>
        <Box sx={{ maxHeight: 320, overflowY: "auto" }}>{children}</Box>
      </ToolOutput>
    </ToolCard>
  );
}
