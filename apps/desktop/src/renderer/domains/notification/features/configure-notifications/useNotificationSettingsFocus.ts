import { useEffect, useState } from "react";
import {
  type NotificationSettingsFocusItemId,
  getNotificationSettingsAnchorId,
  isNotificationSettingsFocusItemId,
} from "./notificationSettingsCatalog";

type UseNotificationSettingsFocusInput = {
  focusItemId?: NotificationSettingsFocusItemId | null;
  isLoading: boolean;
  isAdvancedSettingsVisible: boolean;
  isSoundSettingsVisible: boolean;
};

/**
 * Resolves whether one focused setting row is currently rendered under the active notification toggle state.
 */
function isFocusableSettingsItemVisible(input: {
  focusItemId: NotificationSettingsFocusItemId;
  isAdvancedSettingsVisible: boolean;
  isSoundSettingsVisible: boolean;
}): boolean {
  if (input.focusItemId === "enabled") {
    return true;
  }

  if (input.focusItemId === "os-enabled") {
    return input.isAdvancedSettingsVisible;
  }

  if (!input.isAdvancedSettingsVisible) {
    return false;
  }

  if (
    input.focusItemId === "volume" ||
    input.focusItemId === "sound-run-finished" ||
    input.focusItemId === "sound-run-failed" ||
    input.focusItemId === "sound-pending-question"
  ) {
    return input.isSoundSettingsVisible;
  }
  return true;
}

/**
 * Scrolls a search-focused settings row into view and returns the id to highlight for a short time.
 */
export function useNotificationSettingsFocus({
  focusItemId,
  isLoading,
  isAdvancedSettingsVisible,
  isSoundSettingsVisible,
}: UseNotificationSettingsFocusInput): NotificationSettingsFocusItemId | null {
  const [highlightedFocusItemId, setHighlightedFocusItemId] = useState<NotificationSettingsFocusItemId | null>(null);

  useEffect(() => {
    if (!isNotificationSettingsFocusItemId(focusItemId)) {
      return;
    }
    if (isLoading) {
      return;
    }
    if (!isFocusableSettingsItemVisible({ focusItemId, isAdvancedSettingsVisible, isSoundSettingsVisible })) {
      return;
    }

    const targetElement = document.getElementById(getNotificationSettingsAnchorId(focusItemId));
    if (!targetElement) {
      return;
    }

    targetElement.scrollIntoView({
      block: "center",
      behavior: "smooth",
    });
    setHighlightedFocusItemId(focusItemId);

    const timeoutId = window.setTimeout(() => {
      setHighlightedFocusItemId((currentItem) => (currentItem === focusItemId ? null : currentItem));
    }, 1800);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [focusItemId, isLoading, isAdvancedSettingsVisible, isSoundSettingsVisible]);

  return highlightedFocusItemId;
}
