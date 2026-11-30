import type { ExternalAppId } from "../../../shared/contracts/externalApps";

/**
 * Project feature vocabulary. Projects are the daemon's ProjectWithWorkspaces.
 */
export type WorkspaceStoreOrganizationPreference = {
  lastUsedExternalAppId?: ExternalAppId;
};
