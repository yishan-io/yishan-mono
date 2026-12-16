import { Box, Button, Popper, type PopperProps } from "@mui/material";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { LuMessageCircleQuestion, LuMessageSquareQuote } from "react-icons/lu";
import { FloatingSurface } from "./FloatingSurface";

type Props = {
  /** What the buttons stand above: the selected text or lines. */
  anchorEl: PopperProps["anchorEl"];
  /** Quotes the selection into the chat's composer; no button without it. */
  onAskInChat?: () => void;
  /** Asks a side question about the selection; no button without it. */
  onAskAside?: () => void;
};

/** Pressing a button must not clear the selection it is about. */
const keepSelection = (event: MouseEvent) => event.preventDefault();

/** Small floating buttons above a selection: quote it into the chat, or ask a side question about it. */
export function AskButton({ anchorEl, onAskInChat, onAskAside }: Props) {
  const { t } = useTranslation();
  if (!onAskInChat && !onAskAside) return null;
  return (
    <Popper open anchorEl={anchorEl} placement="top" sx={{ zIndex: "tooltip" }}>
      <FloatingSurface sx={{ mb: 0.5 }}>
        <Box sx={{ display: "flex" }}>
          {onAskInChat ? (
            <Button
              size="small"
              startIcon={<LuMessageSquareQuote size={14} />}
              onMouseDown={keepSelection}
              onClick={onAskInChat}
            >
              {t("common.actions.askInChat")}
            </Button>
          ) : null}
          {onAskAside ? (
            <Button
              size="small"
              startIcon={<LuMessageCircleQuestion size={14} />}
              onMouseDown={keepSelection}
              onClick={onAskAside}
            >
              {t("common.actions.askAside")}
            </Button>
          ) : null}
        </Box>
      </FloatingSurface>
    </Popper>
  );
}
