import { sessionStore } from "@renderer/domains/session";

/**
 * Watches the session while a command runs: `isCurrent` turns false for good
 * when the user, organization or daemon changes, even if it changes back.
 * Call `dispose` when the command ends.
 */
export function trackSessionScope() {
  const capturedSession = sessionStore.getState();
  let isCurrent = true;
  const unsubscribe = sessionStore.subscribe((current) => {
    if (
      current.currentUserId !== capturedSession.currentUserId ||
      current.selectedOrganizationId !== capturedSession.selectedOrganizationId ||
      current.daemonId !== capturedSession.daemonId
    )
      isCurrent = false;
  });
  return {
    organizationId: capturedSession.selectedOrganizationId?.trim(),
    isCurrent: () => isCurrent,
    dispose: unsubscribe,
  };
}
