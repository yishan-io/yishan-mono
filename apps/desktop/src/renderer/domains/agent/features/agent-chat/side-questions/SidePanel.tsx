import { Box } from "@mui/material";
import { ColumnSeparator } from "@renderer/ui/common/ColumnSeparator";
import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { useKeepFocusInside } from "./useKeepFocusInside";

/** Below this width of the chat the panel covers the conversation instead of standing beside it. */
const MIN_DOCKED_CHAT_WIDTH_PX = 760;

/** What the docked panel leaves to the conversation. */
const MIN_CONVERSATION_WIDTH_PX = 380;

/** What stays visible of a narrow chat that the panel covers. */
const UNCOVERED_WIDTH_PX = 48;

type Props = {
  onClose: () => void;
  /** The panel's sections, from top to bottom. */
  children: ReactNode;
};

/** The column at the right of a chat. Its parent must be a size container. Escape inside it closes only it. */
export function SidePanel({ onClose, children }: Props) {
  const { t } = useTranslation();
  const width = sideQuestionPanelStore((state) => state.width);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const keepFocus = useKeepFocusInside(panelRef);
  const resizeFrom = useRef({ clientX: 0, width: 0 });

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };

  return (
    <Box
      ref={panelRef}
      {...keepFocus}
      component="aside"
      aria-label={t("agentChat.sideQuestions.title")}
      // Takes the focus on a click, so Escape reaches the panel.
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      style={{ width }}
      sx={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 2,
        maxWidth: `calc(100% - ${UNCOVERED_WIDTH_PX}px)`,
        display: "flex",
        flexShrink: 0,
        outline: "none",
        bgcolor: "background.default",
        borderLeft: 1,
        borderColor: "divider",
        boxShadow: 3,
        [`@container (min-width: ${MIN_DOCKED_CHAT_WIDTH_PX}px)`]: {
          position: "relative",
          maxWidth: `calc(100% - ${MIN_CONVERSATION_WIDTH_PX}px)`,
          boxShadow: "none",
        },
      }}
    >
      <ColumnSeparator
        ariaLabel={t("agentChat.sideQuestions.resize")}
        onResizeStart={(clientX) => {
          // The panel may be narrower than its set width in a narrow chat.
          resizeFrom.current = { clientX, width: panelRef.current?.offsetWidth ?? width };
        }}
        onResizeMove={(clientX) =>
          sideQuestionPanelStore.getState().setWidth(resizeFrom.current.width + resizeFrom.current.clientX - clientX)
        }
      />
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>{children}</Box>
    </Box>
  );
}
