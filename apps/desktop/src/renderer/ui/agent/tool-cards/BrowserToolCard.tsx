import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  TbBrowser,
  TbCamera,
  TbClick,
  TbCode,
  TbFileCode,
  TbKeyboard,
  TbListTree,
  TbNetwork,
  TbRefresh,
  TbTerminal2,
  TbWorld,
} from "react-icons/tb";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolResultProps } from "./types";

/** What a browser_* call did; a key of agentChat.toolCard.browser.actions. */
export type BrowserAction =
  | "listTabs"
  | "open"
  | "reload"
  | "console"
  | "network"
  | "responseBody"
  | "snapshot"
  | "screenshot"
  | "eval"
  | "click"
  | "type";

/** A badge: a key of agentChat.toolCard.browser.badges (with its count), or text shown as is. */
export type BrowserBadge = { key?: string; count?: number; text?: string; color: string };

const ICON_SIZE = 14;

const ICONS: Record<BrowserAction, ReactNode> = {
  listTabs: <TbBrowser size={ICON_SIZE} />,
  open: <TbWorld size={ICON_SIZE} />,
  reload: <TbRefresh size={ICON_SIZE} />,
  console: <TbTerminal2 size={ICON_SIZE} />,
  network: <TbNetwork size={ICON_SIZE} />,
  responseBody: <TbFileCode size={ICON_SIZE} />,
  snapshot: <TbListTree size={ICON_SIZE} />,
  screenshot: <TbCamera size={ICON_SIZE} />,
  eval: <TbCode size={ICON_SIZE} />,
  click: <TbClick size={ICON_SIZE} />,
  type: <TbKeyboard size={ICON_SIZE} />,
};

type Props = ToolResultProps & {
  action: BrowserAction;
  /** What the call acted on: a URL, an element, a selector, a script. */
  target: string;
  badges: BrowserBadge[];
  entries: [string, string][];
};

/**
 * A call to the browser tools on the workspace's browser tabs: what was done, to what, and how it
 * went (load errors, counts); on opening, its arguments and the result the agent read.
 */
export function BrowserToolCard({ action, target, badges, entries, output, isError }: Props) {
  const { t } = useTranslation();
  const labels = badges.map((badge) => ({
    label: badge.text ?? t(`agentChat.toolCard.browser.badges.${badge.key}`, { count: badge.count }),
    color: badge.color,
  }));

  return (
    <ToolCard
      isError={isError}
      summaryTestId="browser-tool-card"
      expandable={entries.length > 0 || !!output}
      summary={
        <ToolPathSummary
          action={t(`agentChat.toolCard.browser.actions.${action}`)}
          icon={ICONS[action]}
          path={target}
          wrap={false}
          suffix={
            labels.length > 0 ? (
              <Box sx={{ display: "flex", gap: 0.5, flexShrink: 0 }}>
                {labels.map((badge) => (
                  <ToolSummaryBadge key={badge.label} {...badge} />
                ))}
              </Box>
            ) : null
          }
        />
      }
    >
      {entries.length > 0 ? (
        <ToolSection label={t("agentChat.toolCard.labels.arguments")}>
          <ToolArguments entries={entries} />
        </ToolSection>
      ) : null}
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.browser.output")} />
    </ToolCard>
  );
}
