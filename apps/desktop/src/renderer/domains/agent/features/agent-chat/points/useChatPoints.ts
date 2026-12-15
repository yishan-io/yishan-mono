import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import type { ConversationPoint } from "@yishan-io/core/daemon/generated";
import { useEffect } from "react";
import { refreshPoints } from "../../../mutations/pointMutations";
import { pointQueries } from "../../../queries/pointQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { hasPointList } from "./points";

type Input = {
  sessionId: string;
  isActive: boolean;
  /** A view that only shows a run has no points. */
  isReadOnly: boolean;
};

const NO_POINTS: ConversationPoint[] = [];

/**
 * A chat's points while points are on. Opening the chat brings its list up to date when the chat
 * added messages since the list was made.
 */
export function useChatPoints({ sessionId, isActive, isReadOnly }: Input) {
  const scope = useQueryScope();
  const chat = agentSessionStore((state) => state.sessions[sessionId]);
  const workspaceId = chat?.workspaceId ?? "";
  const agent = chat?.agent === "claude" ? "claude" : "ys";
  // Only the user's own chats have points; a sub-agent's is part of its parent's.
  const hasPoints = !isReadOnly && chat?.view === "full";
  const { data: config } = useQuery({ ...pointQueries.config(scope), enabled: hasPoints });
  const isOn = hasPoints && config?.enabled === true;
  const { data } = useQuery({ ...pointQueries.list(scope, sessionId), enabled: isOn });

  useEffect(() => {
    if (!isOn || !isActive) return;
    // A failed refresh leaves the list as it was; the next quiet moment of the chat updates it.
    void refreshPoints({ sessionId, workspaceId, agent }).catch(() => undefined);
  }, [agent, isActive, isOn, sessionId, workspaceId]);

  const points = isOn ? (data?.points ?? NO_POINTS) : NO_POINTS;
  return { points, isUpdating: isOn && data?.updating === true, hasList: hasPointList(points) };
}
