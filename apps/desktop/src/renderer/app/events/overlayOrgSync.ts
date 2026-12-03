import { sessionStore } from "@renderer/domains/session";
import { layoutStore } from "../state/layoutStore";

/** Closes the overlay panel when another organization is selected, since it shows the previous one's data. */
export function startOverlayOrgSync(): () => void {
  return sessionStore.subscribe((state, previous) => {
    if (previous.selectedOrganizationId && state.selectedOrganizationId !== previous.selectedOrganizationId) {
      layoutStore.getState().setOverlayPanel(null);
    }
  });
}
