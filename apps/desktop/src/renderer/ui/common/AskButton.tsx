import { Button, Popper, type PopperProps } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuMessageCircleQuestion } from "react-icons/lu";
import { FloatingSurface } from "./FloatingSurface";

type Props = {
  /** What the button stands above: the selected text or lines. */
  anchorEl: PopperProps["anchorEl"];
  onAsk: () => void;
};

/** A small floating "Ask" button above a selection, to ask a side question about it. */
export function AskButton({ anchorEl, onAsk }: Props) {
  const { t } = useTranslation();
  return (
    <Popper open anchorEl={anchorEl} placement="top" sx={{ zIndex: "tooltip" }}>
      <FloatingSurface sx={{ mb: 0.5 }}>
        <Button
          size="small"
          startIcon={<LuMessageCircleQuestion size={14} />}
          // Pressing the button must not clear the selection it is about.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onAsk}
        >
          {t("common.actions.ask")}
        </Button>
      </FloatingSurface>
    </Popper>
  );
}
