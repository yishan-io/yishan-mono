import { Box, Switch, Typography } from "@mui/material";
import { type ReactNode, useId } from "react";
import { FieldLabel } from "./FieldLabel";

type Props = {
  /** What the switch turns on, not its current state. */
  label: ReactNode;
  help?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

/** An on/off setting: its label and help on the left, the switch on the right. */
export function SwitchField({ label, help, checked, disabled, onChange }: Props) {
  const labelId = useId();

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <FieldLabel id={labelId}>{label}</FieldLabel>
        {help ? (
          <Typography variant="caption" color="textSecondary" sx={{ display: "block", mt: 0.25 }}>
            {help}
          </Typography>
        ) : null}
      </Box>
      <Switch
        checked={checked}
        disabled={disabled}
        onChange={(_, next) => onChange(next)}
        slotProps={{ input: { "aria-labelledby": labelId } }}
      />
    </Box>
  );
}
