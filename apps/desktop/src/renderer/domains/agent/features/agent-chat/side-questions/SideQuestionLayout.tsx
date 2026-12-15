import { Box, Stack } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useState } from "react";
import { sideQuestionQueries } from "../../../queries/sideQuestionQueries";
import { selectSideQuestionPanel, sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { PointsSection } from "../points/PointsSection";
import { PointsToggle } from "../points/PointsToggle";
import { groupPoints } from "../points/points";
import { useChatPoints } from "../points/useChatPoints";
import { PanelToggle } from "./PanelToggle";
import { SelectionAskButton } from "./SelectionAskButton";
import { SidePanel } from "./SidePanel";
import { SideQuestionSection } from "./SideQuestionSection";
import { hasNewsSince, useCanAskSideQuestions } from "./sideQuestions";

type Props = {
  sessionId: string;
  workspaceId: string;
  agent: "ys" | "claude";
  /** Whether the chat keeps a list of its points: only the user's own chats do. */
  hasPoints: boolean;
  cwd: string;
  isActive: boolean;
  /** A view that only shows a run: it has no side questions and no points. */
  isReadOnly: boolean;
  /** The chat. */
  children: ReactNode;
};

const NO_ITEMS: never[] = [];

/** Places the side panel beside a chat, with its points and side questions, and the ways to open it on top of the chat. */
export function SideQuestionLayout({
  sessionId,
  workspaceId,
  agent,
  hasPoints,
  cwd,
  isActive,
  isReadOnly,
  children,
}: Props) {
  const scope = useQueryScope();
  const canAsk = useCanAskSideQuestions(sessionId);
  const isAvailable = canAsk && !isReadOnly;
  const points = useChatPoints({
    sessionId,
    workspaceId,
    agent,
    isActive,
    isReadOnly: isReadOnly || !hasPoints,
  });
  const hasPanel = isAvailable || points.hasList;
  const { data: items = NO_ITEMS } = useQuery({
    ...sideQuestionQueries.list(scope, sessionId),
    enabled: isAvailable,
  });
  const { isOpen, closedAt } = sideQuestionPanelStore((state) => selectSideQuestionPanel(state, sessionId));
  const [chat, setChat] = useState<HTMLElement | null>(null);
  const handleClose = useCallback(() => sideQuestionPanelStore.getState().close(sessionId), [sessionId]);
  const handleOpen = useCallback(() => sideQuestionPanelStore.getState().open(sessionId), [sessionId]);

  return (
    // The panel stands beside the chat or covers it by the width of this container.
    <Box sx={{ display: "flex", height: "100%", minWidth: 0, position: "relative", containerType: "inline-size" }}>
      <Box ref={setChat} sx={{ flex: 1, minWidth: 0, height: "100%", position: "relative" }}>
        {children}
        {isAvailable && isActive && chat ? <SelectionAskButton sessionId={sessionId} container={chat} /> : null}
        {hasPanel && !isOpen && (points.hasList || items.length > 0) ? (
          <Stack direction="row" spacing={1} sx={{ position: "absolute", top: 8, right: 20, zIndex: 1 }}>
            {points.hasList ? (
              <PointsToggle waiting={groupPoints(points.points).waiting.length} onOpen={handleOpen} />
            ) : null}
            {isAvailable && items.length > 0 ? (
              <PanelToggle count={items.length} hasNews={hasNewsSince(items, closedAt)} onOpen={handleOpen} />
            ) : null}
          </Stack>
        ) : null}
      </Box>
      {hasPanel && isOpen ? (
        <SidePanel onClose={handleClose}>
          {points.hasList ? (
            <PointsSection sessionId={sessionId} points={points.points} isUpdating={points.isUpdating} />
          ) : null}
          {isAvailable ? <SideQuestionSection sessionId={sessionId} items={items} cwd={cwd} /> : null}
        </SidePanel>
      ) : null}
    </Box>
  );
}
