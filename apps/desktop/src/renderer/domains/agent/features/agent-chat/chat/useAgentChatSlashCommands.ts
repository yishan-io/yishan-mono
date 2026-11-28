import type { AgentChatRuntime } from "@renderer/domains/workbench";
import { useEffect, useState } from "react";
import { getCachedAgentChatSlashCommands, loadAgentChatSlashCommands } from "./agentChatSlashCommandCache";
import type { RichComposerSlashCommand } from "./composer/RichComposer";
import { getCachedYsSlashCommands, loadYsSlashCommands } from "./ysSlashCommands";

function cachedCommands(isYs: boolean, cwd: string): RichComposerSlashCommand[] {
  return (isYs ? getCachedYsSlashCommands(cwd) : getCachedAgentChatSlashCommands()) ?? [];
}

/**
 * Loads the composer's slash commands: for a Yishan agent tab the skills its
 * cwd loads; for a pi tab (runtime absent) pi's skills and sub-agents.
 */
export function useAgentChatSlashCommands(options?: {
  runtime?: AgentChatRuntime;
  cwd?: string;
}): RichComposerSlashCommand[] {
  const isYs = options?.runtime === "ys" && Boolean(options.cwd);
  const cwd = options?.cwd ?? "";
  const [slashCommands, setSlashCommands] = useState<RichComposerSlashCommand[]>(() => cachedCommands(isYs, cwd));

  useEffect(() => {
    let isDisposed = false;
    setSlashCommands(cachedCommands(isYs, cwd));
    void (isYs ? loadYsSlashCommands(cwd) : loadAgentChatSlashCommands()).then((next) => {
      if (!isDisposed) setSlashCommands(next);
    });
    return () => {
      isDisposed = true;
    };
  }, [cwd, isYs]);

  return slashCommands;
}
