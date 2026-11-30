import { type DesktopAgentKind, isDesktopAgentKind } from "@renderer/domains/agent";
import { getWorkspaces } from "@renderer/domains/workspace";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import { consumeExplicitlyClosedTerminalTabId } from "../runtime/terminalCloseTombstones";
import { DEFAULT_TERMINAL_TITLE, findSessionByDaemonId, terminalSessionStore } from "../state/terminalSessionStore";
import { endTerminalSession } from "../terminalSessionFlows";

type TerminalSessionChangedPayload = DaemonEventPayload<"terminal.session.changed">;

type TerminalSessionReconcilerDependencies = {
  closeTerminalSession?: (daemonSessionId: string) => Promise<void>;
};

/** Applies one daemon terminal-session lifecycle event to the terminal sessions. */
export function reconcileTerminalSessionChanged(
  payload: TerminalSessionChangedPayload,
  dependencies: TerminalSessionReconcilerDependencies,
): void {
  const store = terminalSessionStore.getState();

  if (payload.action !== "created") {
    const ended = findSessionByDaemonId(payload.sessionId);
    if (ended) endTerminalSession(ended.id);
    return;
  }

  const known = findSessionByDaemonId(payload.sessionId);
  if (known) {
    applyLifecycleMetadata(known.id, payload);
    return;
  }

  const requestedId = normalizeOptionalText(payload.tabId);
  if (requestedId) {
    if (consumeExplicitlyClosedTerminalTabId(requestedId)) {
      void dependencies.closeTerminalSession?.(payload.sessionId).catch((error) => {
        console.warn(
          "[terminalSessionTabReconciler] Failed to clean up orphan terminal session after local close",
          payload.sessionId,
          getErrorMessage(error),
        );
      });
      return;
    }
    const requested = store.sessions[requestedId];
    if (requested) {
      // The daemon's word wins: a stale id (for example from before a daemon restart) is replaced.
      if (requested.daemonSessionId !== payload.sessionId) {
        store.update(requestedId, { daemonSessionId: payload.sessionId });
      }
      applyLifecycleMetadata(requestedId, payload);
      return;
    }
  }

  // A session started elsewhere (for example the CLI): show it.
  if (!getWorkspaces().some((workspace) => workspace.id === payload.workspaceId)) return;
  store.add({
    id: requestedId ?? generateId(),
    workspaceId: payload.workspaceId,
    daemonSessionId: payload.sessionId,
    paneId: normalizeOptionalText(payload.paneId),
    title: normalizeOptionalText(payload.title) ?? DEFAULT_TERMINAL_TITLE,
    agentKind: resolveDesktopAgentKind(payload.agentKind),
    reveal: true,
  });
}

/** The daemon's title and agent fill in only what it knows: an empty value is not news. */
function applyLifecycleMetadata(id: string, payload: TerminalSessionChangedPayload): void {
  const title = normalizeOptionalText(payload.title);
  const agentKind = resolveDesktopAgentKind(payload.agentKind);
  terminalSessionStore.getState().update(id, {
    ...(title ? { title } : {}),
    ...(agentKind ? { agentKind } : {}),
  });
}

function normalizeOptionalText(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function resolveDesktopAgentKind(value: string | undefined): DesktopAgentKind | undefined {
  const normalized = normalizeOptionalText(value);
  return normalized && isDesktopAgentKind(normalized) ? normalized : undefined;
}
