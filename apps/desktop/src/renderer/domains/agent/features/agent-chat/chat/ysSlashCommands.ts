import { listAgentSessionSkills } from "../../../daemon/daemonAgentSessionProcedures";
import type { RichComposerSlashCommand } from "./composer/RichComposer";

/**
 * Slash commands of Yishan agent chats: the skills a session in the cwd
 * loads, as the daemon lists them. Loaded once per cwd in this renderer.
 * Sub-agent commands are not offered until the native sub-agents exist.
 */

const cachedByCwd = new Map<string, RichComposerSlashCommand[]>();
const loadingByCwd = new Map<string, Promise<RichComposerSlashCommand[]>>();

/** Returns the cwd's slash commands when already loaded. */
export function getCachedYsSlashCommands(cwd: string): RichComposerSlashCommand[] | null {
  return cachedByCwd.get(cwd) ?? null;
}

/** Loads the cwd's slash commands once and shares them across tabs; a failed load offers none. */
export function loadYsSlashCommands(cwd: string): Promise<RichComposerSlashCommand[]> {
  const cached = cachedByCwd.get(cwd);
  if (cached) return Promise.resolve(cached);
  const loading = loadingByCwd.get(cwd);
  if (loading) return loading;
  const load = listAgentSessionSkills({ cwd })
    .then((skills) =>
      [...skills]
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((skill) => ({
          id: `skill:${skill.name}`,
          category: "skill" as const,
          title: `/${skill.name}`,
          description: skill.description,
          searchText: skill.name,
        })),
    )
    .catch(() => [] as RichComposerSlashCommand[])
    .then((commands) => {
      cachedByCwd.set(cwd, commands);
      loadingByCwd.delete(cwd);
      return commands;
    });
  loadingByCwd.set(cwd, load);
  return load;
}
