import { type Preference, toFields } from "@renderer/domains/preferences";

/** What happens to a write outside the allowed folders. */
export const SANDBOX_MODES = ["off", "record", "enforce"] as const;
export type SandboxMode = (typeof SANDBOX_MODES)[number];

/** One level's choice. A project without a mode uses the one of all projects. */
export type SandboxWriteSettings<Mode = SandboxMode> = { mode: Mode; folders: string[] };
export type ProjectSandboxWriteSettings = SandboxWriteSettings<SandboxMode | undefined>;

/** Writes are their own part, so limits on the network can be added beside them. */
type SandboxSettings = {
  write: SandboxWriteSettings;
  projects: Record<string, { write: ProjectSandboxWriteSettings }>;
};

/**
 * Where Claude Code may write. The daemon reads the key at each start of Claude Code
 * (`apps/cli/internal/sandbox/settings.go`); only the settings page writes it.
 */
export const sandboxPreference: Preference<SandboxSettings> = {
  key: "agent.sandbox",
  parse: (stored) => {
    const { write, projects } = toFields(stored);
    const { mode, folders } = parseWrite(write);
    return {
      write: { mode: mode ?? "off", folders },
      projects: Object.fromEntries(
        Object.entries(toFields(projects)).map(([id, project]) => [id, { write: parseWrite(toFields(project).write) }]),
      ),
    };
  },
};

/** Whether a folder is allowed already, itself or through a folder above it, for the project or for all. */
export function isFolderAllowed({ write, projects }: SandboxSettings, projectId: string, folder: string): boolean {
  const allowed = [...write.folders, ...(projects[projectId]?.write.folders ?? [])];
  return allowed.some((parent) => folder === parent || folder.startsWith(`${parent}/`));
}

function parseWrite(stored: unknown): ProjectSandboxWriteSettings {
  const { mode, folders } = toFields(stored);
  return {
    mode: SANDBOX_MODES.find((known) => known === mode),
    folders: Array.isArray(folders) ? folders.filter((folder): folder is string => typeof folder === "string") : [],
  };
}
