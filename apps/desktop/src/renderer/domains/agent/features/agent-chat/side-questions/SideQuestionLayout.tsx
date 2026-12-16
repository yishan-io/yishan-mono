import { Box } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useState } from "react";
import { sideQuestionQueries } from "../../../queries/sideQuestionQueries";
import { selectSideQuestionPanel, sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { PanelToggle } from "./PanelToggle";
import { SelectionAskButton } from "./SelectionAskButton";
import { SidePanel } from "./SidePanel";
import { SideQuestionSection } from "./SideQuestionSection";
import { hasNewsSince, useCanAskSideQuestions } from "./sideQuestions";

type Props = {
  sessionId: string;
  cwd: string;
  isActive: boolean;
  /** A view that only shows a run: it has no side questions. */
  isReadOnly: boolean;
  /** The chat shows its composer, so selected text can be quoted into it. */
  hasComposer: boolean;
  /** The chat. */
  children: ReactNode;
};

const NO_ITEMS: never[] = [];

/** Places the side question panel beside a chat, and the ways to open it on top of the chat. */
export function SideQuestionLayout({ sessionId, cwd, isActive, isReadOnly, hasComposer, children }: Props) {
  const scope = useQueryScope();
  const canAsk = useCanAskSideQuestions(sessionId);
  const isAvailable = canAsk && !isReadOnly;
  const { data: items = NO_ITEMS } = useQuery({
    ...sideQuestionQueries.list(scope, sessionId),
    enabled: isAvailable,
  });
  const { isOpen, closedAt } = sideQuestionPanelStore((state) => selectSideQuestionPanel(state, sessionId));
  const [chat, setChat] = useState<HTMLElement | null>(null);
  const handleClose = useCallback(() => sideQuestionPanelStore.getState().close(sessionId), [sessionId]);

  return (
    // The panel stands beside the chat or covers it by the width of this container.
    <Box sx={{ display: "flex", height: "100%", minWidth: 0, position: "relative", containerType: "inline-size" }}>
      <Box ref={setChat} sx={{ flex: 1, minWidth: 0, height: "100%", position: "relative" }}>
        {children}
        {(isAvailable || hasComposer) && isActive && chat ? (
          <SelectionAskButton
            sessionId={sessionId}
            container={chat}
            canAskInChat={hasComposer}
            canAskAside={isAvailable}
          />
        ) : null}
        {isAvailable && !isOpen && items.length > 0 ? (
          <PanelToggle
            count={items.length}
            hasNews={hasNewsSince(items, closedAt)}
            onOpen={() => sideQuestionPanelStore.getState().open(sessionId)}
          />
        ) : null}
      </Box>
      {isAvailable && isOpen ? (
        <SidePanel onClose={handleClose}>
          <SideQuestionSection sessionId={sessionId} items={items} cwd={cwd} />
        </SidePanel>
      ) : null}
    </Box>
  );
}
