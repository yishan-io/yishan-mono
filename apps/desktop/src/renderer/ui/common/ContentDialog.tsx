import { Box, Dialog, DialogActions, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";

/** Widths a content dialog may take, from MUI's breakpoints: 600, 900 and 1200px. */
export type ContentDialogSize = "sm" | "md" | "lg";

type Props = {
  open: boolean;
  title: ReactNode;
  /** Shown before the title. */
  icon?: ReactNode;
  /** Controls between the title and the close button. */
  headerActions?: ReactNode;
  size?: ContentDialogSize;
  /** True to take most of the window's height, for content that scrolls inside. */
  fillHeight?: boolean;
  /** True to drop the content's padding, for content that draws its own edges. */
  flush?: boolean;
  /** Buttons at the bottom; most content dialogs have none and close from the title. */
  actions?: ReactNode;
  children: ReactNode;
  onClose: () => void;
};

const FILL_HEIGHT = "85vh";

/** A dialog that shows something: a title with a close button over content, with no form to submit. */
export function ContentDialog({
  open,
  title,
  icon,
  headerActions,
  size = "md",
  fillHeight = false,
  flush = false,
  actions,
  children,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth={size}
      slotProps={{ paper: { sx: fillHeight ? { height: FILL_HEIGHT } : undefined } }}
    >
      <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1, pr: 1.5, pb: 1.5 }}>
        {icon ? (
          <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
            {icon}
          </Box>
        ) : null}
        <Box
          component="h2"
          id={titleId}
          sx={{ m: 0, flex: 1, minWidth: 0, font: "inherit", overflow: "hidden", textOverflow: "ellipsis" }}
        >
          {title}
        </Box>
        {headerActions}
        <IconButton onClick={onClose} aria-label={t("common.actions.close")} sx={{ color: "text.secondary" }}>
          <LuX size={16} />
        </IconButton>
      </DialogTitle>
      <DialogContent
        dividers
        sx={{
          ...(flush ? { p: 0 } : {}),
          ...(fillHeight ? { display: "flex", flexDirection: "column", minHeight: 0 } : {}),
        }}
      >
        {children}
      </DialogContent>
      {actions ? <DialogActions>{actions}</DialogActions> : null}
    </Dialog>
  );
}
