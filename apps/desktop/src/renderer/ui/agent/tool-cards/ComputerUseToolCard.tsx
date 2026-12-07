import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  LuArrowUpDown,
  LuCommand,
  LuEye,
  LuKeyboard,
  LuLayoutGrid,
  LuMousePointerClick,
  LuMove,
  LuPointer,
  LuRectangleEllipsis,
  LuSearch,
  LuTextCursorInput,
} from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolArguments, ToolOutput, ToolSection } from "../ToolSection";
import type { ToolResultProps } from "./types";

/** What a computer-use call did. */
export type ComputerUseAction =
  | "click"
  | "rightClick"
  | "doubleClick"
  | "drag"
  | "find"
  | "look"
  | "listApps"
  | "secondaryAction"
  | "pressKey"
  | "scroll"
  | "setValue"
  | "selectText"
  | "typeText";

const ICON_SIZE = 14;

const ICONS: Record<ComputerUseAction, ReactNode> = {
  click: <LuMousePointerClick size={ICON_SIZE} />,
  rightClick: <LuMousePointerClick size={ICON_SIZE} />,
  doubleClick: <LuMousePointerClick size={ICON_SIZE} />,
  drag: <LuMove size={ICON_SIZE} />,
  find: <LuSearch size={ICON_SIZE} />,
  look: <LuEye size={ICON_SIZE} />,
  listApps: <LuLayoutGrid size={ICON_SIZE} />,
  secondaryAction: <LuPointer size={ICON_SIZE} />,
  pressKey: <LuCommand size={ICON_SIZE} />,
  scroll: <LuArrowUpDown size={ICON_SIZE} />,
  setValue: <LuRectangleEllipsis size={ICON_SIZE} />,
  selectText: <LuTextCursorInput size={ICON_SIZE} />,
  typeText: <LuKeyboard size={ICON_SIZE} />,
};

type Props = ToolResultProps & {
  action: ComputerUseAction;
  /** What the action was done to or with, such as "#46" or the text typed. */
  target: string;
  /** The app the call acted in. */
  app: string;
  /** The window the app showed after the call. */
  window: string;
  entries: [string, string][];
};

/**
 * A computer-use call on the user's desktop: what was done, to what and in which app and window; on
 * opening, its arguments and the app's state after it.
 */
export function ComputerUseToolCard({ action, target, app, window, entries, output, isError }: Props) {
  const { t } = useTranslation();
  const place = [app, window].filter(Boolean).join(" · ");

  return (
    <ToolCard
      isError={isError}
      summaryTestId="computer-use-tool-card"
      summary={
        <ToolPathSummary
          action={t(`agentChat.toolCard.computerUse.actions.${action}`)}
          icon={ICONS[action]}
          path={target}
          wrap={false}
          suffix={
            place ? (
              <Box sx={{ flexShrink: 0 }}>
                <ToolSummaryBadge label={place} color="text.secondary" />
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
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.computerUse.state")} />
    </ToolCard>
  );
}
