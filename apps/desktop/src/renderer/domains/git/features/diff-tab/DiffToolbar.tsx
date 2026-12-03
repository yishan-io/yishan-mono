import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  fileCount: number;
  additions: number;
  deletions: number;
  /** The toolbar's buttons. */
  children: ReactNode;
};

/** A bar with the totals of a diff and buttons that change how it shows. */
export function DiffToolbar({ fileCount, additions, deletions, children }: Props) {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        minHeight: 34,
        px: 1.5,
        borderBottom: 1,
        borderColor: "divider",
        display: "flex",
        alignItems: "center",
        gap: 0.25,
        flexShrink: 0,
        bgcolor: (muiTheme) =>
          muiTheme.palette.mode === "dark" ? "background.default" : muiTheme.palette.background.paper,
      }}
    >
      <Typography
        variant="caption"
        noWrap
        sx={{
          color: "text.secondary",
          flex: 1,
        }}
      >
        {t("files.diffToolbar.changed", { count: fileCount })}
        {additions > 0 && (
          <Box component="span" sx={{ ml: 1, color: "success.main" }}>
            +{additions}
          </Box>
        )}
        {deletions > 0 && (
          <Box component="span" sx={{ ml: 1, color: "error.main" }}>
            -{deletions}
          </Box>
        )}
      </Typography>
      {children}
    </Box>
  );
}

type ButtonProps = {
  /** Names the button. */
  label: string;
  /** What clicking does now, when that depends on the state; the label by default. */
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

/** One button of the diff toolbar. */
export function DiffToolbarButton({ label, hint = label, disabled, onClick, children }: ButtonProps) {
  return (
    <Tooltip title={hint}>
      <span>
        <IconButton aria-label={label} disabled={disabled} onClick={onClick} sx={{ ml: 0.25 }}>
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}
