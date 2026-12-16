import { IconButton, Tooltip } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  label: string;
  /** "primary" for send; "ink" for stop, which is not an error. */
  tone: "primary" | "ink";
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
            transition: "background-color 120ms ease, border-color 120ms ease",
            ...TONE_SX[tone],
            "&.Mui-disabled": {
              borderColor: "action.disabledBackground",
              bgcolor: "action.disabledBackground",
              color: "action.disabled",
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
  ink: {
    borderColor: "text.primary",
    bgcolor: "text.primary",
    color: "background.paper",
    "&:hover": { bgcolor: "text.secondary", borderColor: "text.secondary" },
  },
};
