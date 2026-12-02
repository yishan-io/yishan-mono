import { TextField, type TextFieldProps } from "@mui/material";
import { SETTINGS_COMPACT_CONTROL_SX } from "./settingsCompactControlSx";

type Props = Omit<TextFieldProps, "size"> & { width: number };

/** Compact text field used by settings rows. */
export function SettingsCompactTextField({ width, ...controlProps }: Props) {
  return <TextField size="small" sx={{ ...SETTINGS_COMPACT_CONTROL_SX, width }} {...controlProps} />;
}
