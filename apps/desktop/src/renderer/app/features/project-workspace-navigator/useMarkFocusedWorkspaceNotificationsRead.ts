import { chatStore } from "@renderer/domains/agent";
import { useEffect, useState } from "react";

/** Marks the selected workspace's notifications read while the app window has focus. */
export function useMarkFocusedWorkspaceNotificationsRead(selectedWorkspaceId: string) {
  const workspaceUnreadToneByWorkspaceId = chatStore((state) => state.workspaceUnreadToneByWorkspaceId);
  const [isAppFocused, setIsAppFocused] = useState(() => document.hasFocus());

  useEffect(() => {
    const handleWindowFocus = () => {
      setIsAppFocused(true);
    };
    const handleWindowBlur = () => {
      setIsAppFocused(false);
    };

    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  useEffect(() => {
    const focusedWorkspaceId = selectedWorkspaceId.trim();
    if (!isAppFocused || !focusedWorkspaceId) {
      return;
    }

    if (!(focusedWorkspaceId in workspaceUnreadToneByWorkspaceId)) {
      return;
    }

    chatStore.getState().markWorkspaceNotificationsRead(focusedWorkspaceId);
  }, [isAppFocused, selectedWorkspaceId, workspaceUnreadToneByWorkspaceId]);
}
