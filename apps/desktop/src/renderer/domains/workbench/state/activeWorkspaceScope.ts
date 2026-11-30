/**
 * Transitional: which workspace the tabs default to when a caller gives none.
 * The selection is the workspace Domain's (workspaceSelectionStore), and
 * Workbench must not import it, so App wires a reader in at startup. This goes
 * away when the tab system moves into app (tab plan, step 5).
 */
let readActiveWorkspaceId: () => string = () => "";

export function setActiveWorkspaceIdReader(read: () => string): void {
  readActiveWorkspaceId = read;
}

export function getActiveWorkspaceId(): string {
  return readActiveWorkspaceId();
}
