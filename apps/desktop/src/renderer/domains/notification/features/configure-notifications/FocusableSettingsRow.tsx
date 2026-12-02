import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { type NotificationSettingsFocusItemId, getNotificationSettingsAnchorId } from "./notificationSettingsCatalog";

type FocusableSettingsRowProps = {
  itemId: NotificationSettingsFocusItemId;
  focusedItemId: NotificationSettingsFocusItemId | null;
  children: ReactNode;
};

/**
 * Wraps one settings row with a stable anchor and temporary highlight when focused from search.
 */
export function FocusableSettingsRow({ itemId, focusedItemId, children }: FocusableSettingsRowProps) {
  const isFocused = focusedItemId === itemId;
  return (
    <Box
      id={getNotificationSettingsAnchorId(itemId)}
      sx={{
        borderRadius: 1,
        scrollMarginTop: 24,
        backgroundColor: isFocused ? "action.hover" : "transparent",
        transition: "background-color 220ms ease",
      }}
    >
      {children}
    </Box>
  );
}
