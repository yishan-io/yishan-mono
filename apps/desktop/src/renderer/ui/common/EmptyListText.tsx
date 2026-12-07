import { Typography } from "@mui/material";
import type { ReactNode } from "react";

/**
 * The line a list, table or card shows when it has no items: secondary body text with the same space above and
 * below everywhere. An empty page or pane is `EmptyState` instead.
 */
export function EmptyListText({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="textSecondary" sx={{ py: 1.5 }}>
      {children}
    </Typography>
  );
}
