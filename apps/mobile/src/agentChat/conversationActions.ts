import { getErrorMessage } from "@yishan-io/core";
import {
  AGENT_SESSION_PROTOCOL,
  type AgentSessionEventEnvelope,
  type AgentSessionMessage,
} from "@yishan-io/core/daemon";

import { type Transcript, applySessionEvent, createTranscript, prependMessages } from "@/agentChat/transcript";
import { getDaemonClient, getDaemonEvents, subscribeResync } from "@/connection/connectionActions";

const PAGE_SIZE = 40;

/** What a watched conversation reports: the transcript once read, or why it could not be read. */
export type ConversationUpdate = { transcript: Transcript | null; error: string | null };

/** A watched ys conversation; dispose stops watching. */
export type ConversationWatch = {
  loadEarlier: () => Promise<void>;
  dispose: () => void;
};

/**
 * Follows one ys session read-only: attaches to receive its events (next to
 * the desktop, without taking the session's tab), reads its newest messages,
 * applies events live and attaches again after a dropped connection.
 */
export function watchConversation(
  sessionId: string,
  onUpdate: (update: ConversationUpdate) => void,
): ConversationWatch {
  let transcript: Transcript | null = null;
  let pending: AgentSessionEventEnvelope[] = [];
  let disposed = false;

  const publish = (error: string | null = null) => {
    if (!disposed) onUpdate({ transcript, error });
  };

  const stopEvents = getDaemonEvents()("agent.session.event", (envelope) => {
    if (envelope.sessionId !== sessionId) return;
    if (!transcript) {
      pending.push(envelope);
      return;
    }
    transcript = applySessionEvent(transcript, envelope);
    publish();
  });

  const load = async () => {
    try {
      const client = getDaemonClient();
      const { snapshot } = await client.call("agentSession.attach", { protocol: AGENT_SESSION_PROTOCOL, sessionId });
      const page = await client.call("agentSession.getMessages", { sessionId, limit: PAGE_SIZE });
      let next = createTranscript(snapshot, page.messages as AgentSessionMessage[], page.hasMore);
      for (const envelope of pending) next = applySessionEvent(next, envelope);
      pending = [];
      transcript = next;
      publish();
    } catch (error) {
      publish(getErrorMessage(error));
    }
  };

  const reattach = async () => {
    if (!transcript) {
      await load();
      return;
    }
    try {
      const result = await getDaemonClient().call("agentSession.attach", {
        protocol: AGENT_SESSION_PROTOCOL,
        sessionId,
        afterSeq: transcript.lastSeq,
      });
      if (!result.isReplayComplete) {
        transcript = null;
        await load();
        return;
      }
      for (const envelope of result.replay as AgentSessionEventEnvelope[]) {
        transcript = applySessionEvent(transcript, envelope);
      }
      publish();
    } catch (error) {
      publish(getErrorMessage(error));
    }
  };

  const stopResync = subscribeResync(() => void reattach());
  void load();

  return {
    loadEarlier: async () => {
      const first = transcript?.messages[0];
      if (!transcript?.hasMore || !first?.entryId) return;
      const page = await getDaemonClient().call("agentSession.getMessages", {
        sessionId,
        beforeEntryId: first.entryId,
        limit: PAGE_SIZE,
      });
      if (transcript) transcript = prependMessages(transcript, page.messages as AgentSessionMessage[], page.hasMore);
      publish();
    },
    dispose: () => {
      disposed = true;
      stopEvents();
      stopResync();
    },
  };
}
