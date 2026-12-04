import { Box } from "@mui/material";
import { FindBar } from "@renderer/ui/common/FindBar";
import type { ComponentProps } from "react";

/** Find bar at the terminal's top right corner. */
export function TerminalSearchPanel(props: ComponentProps<typeof FindBar>) {
  return (
    <Box sx={{ position: "absolute", top: 8, right: 12, zIndex: 10 }}>
      <FindBar {...props} />
    </Box>
  );
}
