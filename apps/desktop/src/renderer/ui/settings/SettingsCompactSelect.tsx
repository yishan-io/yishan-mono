import { Select, type SelectProps } from "@mui/material";
import { SETTINGS_COMPACT_CONTROL_SX } from "./settingsCompactControlSx";

type Props = Omit<SelectProps<string>, "size"> & { width: number };

/** Compact select used by settings rows. */
export function SettingsCompactSelect({ width, ...controlProps }: Props) {
  return <Select size="small" sx={{ ...SETTINGS_COMPACT_CONTROL_SX, width }} {...controlProps} />;
}
