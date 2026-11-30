import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { delay } from "@shared/async/delay";
import {
  listPiProviders as listPiProvidersProcedure,
  removePiProvider as removePiProviderProcedure,
  savePiProvider as savePiProviderProcedure,
} from "../daemon/daemonAgentProcedures";
import { DEFAULT_AGENT_COMMANDS } from "../providers/agentSettings";

/** How long to wait after the Pi TUI boots before typing /login. */
const PI_LOGIN_INPUT_DELAY_MS = 2_000;
/** How long to wait for the opened terminal tab to attach a session. */
const PI_LOGIN_TAB_ATTACH_TIMEOUT_MS = 10_000;

/** Error message used when no workspace is open for Pi sign-in. */
export const NO_ACTIVE_WORKSPACE_LOGIN_ERROR = "no-active-workspace";

export type PiProviderStatus = {
  provider: string;
  type: string;
  /** Credential source label for ambient (environment/cloud) entries. */
  source?: string;
  /** Stored provider-scoped env var NAMES (never values). */
  envVars?: string[];
};

export type PiProviderListResult = {
  providers: PiProviderStatus[];
};

/** Normalizes one unknown RPC payload into ordered provider statuses. */
/** Lists providers registered in the yishan pi agent (credential type only). */
export async function listPiProviders(): Promise<PiProviderStatus[]> {
  return (await listPiProvidersProcedure()).providers;
}

/** Saves (adds or replaces) one api_key credential for a pi agent provider. */
export async function savePiProvider(provider: string, key: string, env?: Record<string, string>): Promise<void> {
  await savePiProviderProcedure({ provider, key, env });
}

/** Removes one provider credential from the yishan pi agent. */
export async function removePiProvider(provider: string): Promise<void> {
  await removePiProviderProcedure({ provider });
}

/**
 * Opens a Pi agent terminal tab running the interactive TUI and queues
 * `/login <provider>` so the user can complete subscription/OAuth sign-in.
 * Requires an open workspace (the terminal session is workspace-scoped).
 */
export async function openPiProviderLogin(params: { providerId: string; tabTitle: string }): Promise<void> {
  const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
  if (!workspaceId) {
    throw new Error(NO_ACTIVE_WORKSPACE_LOGIN_ERROR);
  }

  // Lazy import: the terminal index pulls the session runtime, which would
  // re-enter mid-eval when the agent module graph loads it eagerly.
  const { terminalRpc, terminalSessionStore } = await import("@renderer/domains/terminal");
  const terminalId = terminalSessionStore.getState().open({
    workspaceId,
    title: params.tabTitle,
    launchCommand: DEFAULT_AGENT_COMMANDS.pi,
    agentKind: "pi",
  });

  const sessionId = await waitForDaemonSessionId(terminalSessionStore, terminalId, PI_LOGIN_TAB_ATTACH_TIMEOUT_MS);
  if (!sessionId) {
    // Degraded path: the tab is open; the user can type /login manually.
    return;
  }

  await delay(PI_LOGIN_INPUT_DELAY_MS);
  await terminalRpc().writeInput({ sessionId, data: `/login ${params.providerId}\r` });
}

type TerminalSessionsSource = {
  getState: () => { sessions: Record<string, { daemonSessionId?: string } | undefined> };
  subscribe: (
    listener: (state: { sessions: Record<string, { daemonSessionId?: string } | undefined> }) => void,
  ) => () => void;
};

/** Resolves once the terminal's daemon session exists, or with null after the timeout or when it ends. */
function waitForDaemonSessionId(
  store: TerminalSessionsSource,
  terminalId: string,
  timeoutMs: number,
): Promise<string | null> {
  return new Promise((resolve) => {
    const settle = (sessionId: string | null) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(sessionId);
    };
    const check = (state: ReturnType<TerminalSessionsSource["getState"]>) => {
      const session = state.sessions[terminalId];
      if (!session) settle(null);
      else if (session.daemonSessionId) settle(session.daemonSessionId);
    };
    const timer = setTimeout(() => settle(null), timeoutMs);
    const unsubscribe = store.subscribe(check);
    check(store.getState());
  });
}
