import { useTranslation } from "react-i18next";
import { LuBookOpen } from "react-icons/lu";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  path: string;
};

/** A memory file that was read. */
export function MemoryReadToolCard({ path, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard isError={isError} summary={<ToolPathSummary icon={<LuBookOpen size={14} />} path={path} />}>
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.contents")} />
    </ToolCard>
  );
}
