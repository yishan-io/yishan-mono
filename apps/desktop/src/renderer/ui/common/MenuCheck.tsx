import { Box } from "@mui/material";
import { LuCheck } from "react-icons/lu";

/**
 * The check slot at the start of a menu item: a tick when chosen, empty space otherwise, so labels line up. Give the
 * item `role="menuitemradio"` or `"menuitemcheckbox"` and `aria-checked`; the tick itself is hidden from readers.
 */
export function MenuCheck({ checked }: { checked: boolean }) {
  return (
    <Box component="span" aria-hidden="true" sx={{ width: 14, mr: 1, display: "inline-flex", flexShrink: 0 }}>
      {checked ? <LuCheck size={14} /> : null}
    </Box>
  );
}
