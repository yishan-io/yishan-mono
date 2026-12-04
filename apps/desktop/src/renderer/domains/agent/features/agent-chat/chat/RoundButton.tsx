import { IconButton, type Theme, Tooltip } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  label: string;
  tone: "primary" | "error";
  size: number;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

/** A round icon button of the composer. */
export function RoundButton({ label, tone, size, disabled, onClick, children }: Props) {
  return (
    <Tooltip title={label} placement="top">
      <span>
        <IconButton
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          sx={{
            width: size,
            height: size,
            p: 0,
            border: "1px solid",
            borderRadius: 999,
            boxShadow: 1,
            transition: "background-color 120ms ease, border-color 120ms ease",
            ...TONE_SX[tone],
            "&.Mui-disabled": {
              borderColor: "action.disabledBackground",
              bgcolor: "action.disabledBackground",
              color: "action.disabled",
              boxShadow: 0,
            },
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

const TONE_SX = {
  primary: {
    borderColor: "primary.main",
    bgcolor: "primary.main",
    color: "primary.contrastText",
    "&:hover": { bgcolor: "primary.dark" },
  },
  error: {
    borderColor: (theme: Theme) => (theme.palette.mode === "dark" ? "divider" : "error.main"),
    bgcolor: (theme: Theme) => (theme.palette.mode === "dark" ? "background.paper" : "error.main"),
    color: (theme: Theme) => (theme.palette.mode === "dark" ? "text.secondary" : "error.contrastText"),
    "&:hover": { bgcolor: (theme: Theme) => (theme.palette.mode === "dark" ? "action.hover" : "error.dark") },
  },
};
