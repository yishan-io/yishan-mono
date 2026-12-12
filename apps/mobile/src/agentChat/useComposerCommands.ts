import { useQuery } from "@tanstack/react-query";
import { toClaudeCommands, toSlashCommands, toSubagentMentions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";

import type { ComposerCommands } from "@/agentChat/composerSuggestions";
import { sessionSkillsQueryOptions } from "@/agentChat/skillQueries";
import type { Transcript } from "@/agentChat/transcript";
import { useConnectionStore } from "@/state/connectionStore";

const NO_COMMANDS: ComposerCommands = { slashCommands: [], mentions: [] };

/**
 * A Claude Code chat's own commands and subagents, else the skills of the ys chat's folder. A computer that does not
 * let the phone list its skills (Yishan 0.32 or older) suggests none.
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
  return useMemo(() => {
    if (isClaude) {
      return { slashCommands: toClaudeCommands(commands ?? []), mentions: toSubagentMentions(subagents ?? []) };
    }
    return skills ? { slashCommands: toSlashCommands("skill", skills), mentions: [] } : NO_COMMANDS;
  }, [isClaude, commands, subagents, skills]);
}
