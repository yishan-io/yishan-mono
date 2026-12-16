import { useQuery } from "@tanstack/react-query";
import { toClaudeCommands, toSlashCommands, toSubagentMentions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";

import type { ComposerCommands } from "@/agentChat/composerSuggestions";
import { sessionSkillsQueryOptions, subagentRolesQueryOptions } from "@/agentChat/skillQueries";
import type { Transcript } from "@/agentChat/transcript";
import { useConnectionStore } from "@/state/connectionStore";

/**
 * A Claude Code chat's own commands and subagents, else the skills of the ys chat's folder and the ys agent's enabled
 * subagent roles as mentions. A computer that does not let the phone list them (an older Yishan) suggests none.
 */
export function useComposerCommands(transcript: Transcript | null): ComposerCommands {
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const isClaude = transcript?.isClaude ?? false;
  const cwd = transcript?.cwd ?? "";
  const commands = transcript?.commands;
  const subagents = transcript?.subagents;
  const { data: skills } = useQuery({
    ...sessionSkillsQueryOptions(nodeId ?? "", cwd),
    enabled: isConnected && !!nodeId && !isClaude && cwd !== "",
  });
  const { data: roles } = useQuery({
    ...subagentRolesQueryOptions(nodeId ?? ""),
    enabled: isConnected && !!nodeId && !isClaude,
  });
  return useMemo(() => {
    if (isClaude) {
      return { slashCommands: toClaudeCommands(commands ?? []), mentions: toSubagentMentions(subagents ?? []) };
    }
    return {
      slashCommands: toSlashCommands("skill", skills ?? []),
      mentions: toSubagentMentions((roles ?? []).filter((role) => !role.disabled)),
    };
  }, [isClaude, commands, subagents, skills, roles]);
}
