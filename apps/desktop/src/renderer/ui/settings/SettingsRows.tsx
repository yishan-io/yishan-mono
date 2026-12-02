import { Divider, Stack } from "@mui/material";
import type { ReactNode } from "react";

type SettingsRowsProps = {
  children: ReactNode;
};

/**
 * Renders one vertically divided list of settings rows.
 */
export function SettingsRows({ children }: SettingsRowsProps) {
  return <Stack divider={<Divider flexItem />}>{children}</Stack>;
}
