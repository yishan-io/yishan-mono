import { Box } from "@mui/material";
import type { ReactNode } from "react";

/** A page that covers its container. */
export function OverlayPage({ children }: { children: ReactNode }) {
  return <Box sx={{ position: "absolute", inset: 0, zIndex: 100, bgcolor: "background.default" }}>{children}</Box>;
}
