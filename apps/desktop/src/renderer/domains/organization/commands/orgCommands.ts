import { closeOverlayPanel } from "@renderer/domains/workbench";

import { sessionStore } from "@renderer/domains/session";
import {
  createOrganization as createOrganizationFromApi,
  listOrganizations as listOrganizationsFromApi,
} from "../api/orgApi";
import { setCurrentOrganization } from "../daemon/daemonOrganizationProcedures";

/** Creates one organization. */
export async function createOrganization(name: string) {
  return createOrganizationFromApi(name);
}

/** Lists all organizations for the current user. */
export async function listOrganizations() {
  return listOrganizationsFromApi();
}
