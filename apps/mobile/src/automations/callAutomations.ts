import { type DaemonClient, isForbiddenError } from "@yishan-io/core/daemon";

import { AutomationsUnavailableError } from "@/automations/errors";
import { getDaemonClient } from "@/connection/connectionActions";

/** Runs an automation call; a daemon that refuses it remotely is too old and needs an update on the computer. */
export async function callAutomations<T>(run: (client: DaemonClient) => Promise<T>): Promise<T> {
  try {
    return await run(getDaemonClient());
  } catch (error) {
    if (isForbiddenError(error)) throw new AutomationsUnavailableError();
    throw error;
  }
}
