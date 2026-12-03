import type { SidePanes } from "@renderer/app/contracts/sidePanes";
import { popupStore } from "@renderer/app/state/popupStore";
import { fileTreeStore } from "@renderer/domains/files";
import { ACTIONS, subscribeHostEvent } from "@renderer/transport/host/events";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isEditableActiveElement } from "../../../ui/editableTarget";

const WORKSPACE_ROUTE = "/";

/**
 * Runs the actions of the native app menu. All but navigation only work on the
 * workspace page, while no popup is open.
 */
export function useMenuActions({ onToggleLeftPane, onToggleRightPane }: SidePanes): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(
    () =>
      subscribeHostEvent("app.action", (payload) => {
        if (payload.action === ACTIONS.NAVIGATE) {
          navigate(payload.path);
          return;
        }

        if (popupStore.getState().popupCount > 0 || pathname !== WORKSPACE_ROUTE) return;

        switch (payload.action) {
          case ACTIONS.TOGGLE_LEFT_PANE:
            onToggleLeftPane?.();
            break;
          case ACTIONS.TOGGLE_RIGHT_PANE:
            onToggleRightPane?.();
            break;
          case ACTIONS.FILE_DELETE:
            if (!isEditableActiveElement()) fileTreeStore.getState().ask({ kind: "delete" });
            break;
          case ACTIONS.FILE_UNDO:
            if (!isEditableActiveElement()) fileTreeStore.getState().ask({ kind: "undo" });
            break;
        }
      }),
    [navigate, pathname, onToggleLeftPane, onToggleRightPane],
  );
}
