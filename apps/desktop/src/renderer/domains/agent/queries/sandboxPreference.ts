import { type Preference, toFields } from "@renderer/domains/preferences";

/** What happens to a write outside the allowed folders, or a connection to a domain that is not allowed. */
export const SANDBOX_MODES = ["off", "record", "enforce"] as const;
export type SandboxMode = (typeof SANDBOX_MODES)[number];

/** One level's choice. A project without a mode uses the one of all projects. */
type WriteLimits<Mode> = { mode: Mode; folders: string[] };
type NetworkLimits<Mode> = { mode: Mode; domains: string[] };
type Limits<Mode = SandboxMode> = { write: WriteLimits<Mode>; network: NetworkLimits<Mode> };
export type ProjectLimits = Limits<SandboxMode | undefined>;

/** Writes and the network are separate: each has its own mode and list. */
export type SandboxPart = keyof Limits;

export type SandboxSettings = Limits & { projects: Record<string, ProjectLimits> };

/**
 * Where agents may write and which domains they may reach. The daemon reads the key at each start of an agent or of
 * its commands, and the domains at each connection (`apps/cli/internal/sandbox/settings.go`); only the desktop app
 * writes it.
 */
export const sandboxPreference: Preference<SandboxSettings> = {
  key: "agent.sandbox",
  parse: (stored) => {
    const { write, network } = parseLimits(stored);
    return {
      write: { ...write, mode: write.mode ?? "off" },
      network: { ...network, mode: network.mode ?? "off" },
      projects: Object.fromEntries(
        Object.entries(toFields(toFields(stored).projects)).map(([id, project]) => [id, parseLimits(project)]),
      ),
    };
  },
};

/** Whether a folder is allowed already, itself or through a folder above it, for the project or for all. */
export function isFolderAllowed({ write, projects }: SandboxSettings, projectId: string, folder: string): boolean {
  const allowed = [...write.folders, ...(projects[projectId]?.write.folders ?? [])];
  return allowed.some((parent) => folder === parent || folder.startsWith(`${parent}/`));
}

/** Whether a domain is allowed already, itself or through a `*.` entry, for the project or for all. */
export function isDomainAllowed({ network, projects }: SandboxSettings, projectId: string, domain: string): boolean {
  const allowed = [...network.domains, ...(projects[projectId]?.network.domains ?? [])];
  return allowed.some((entry) => (entry.startsWith("*.") ? domain.endsWith(entry.slice(1)) : domain === entry));
}

/** What happens to an agent's writes outside the allowed folders in a project. */
export function writeModeOf({ write, projects }: SandboxSettings, projectId: string): SandboxMode {
  return projects[projectId]?.write.mode ?? write.mode;
}

/** What happens to an agent's connections in a project. */
export function networkModeOf({ network, projects }: SandboxSettings, projectId: string): SandboxMode {
  return projects[projectId]?.network.mode ?? network.mode;
}

/** Whether a project sets anything of its own, rather than only following the settings of all projects. */
export function overridesDefault({ write, network }: ProjectLimits): boolean {
  return write.mode !== undefined || network.mode !== undefined || write.folders.length + network.domains.length > 0;
}

/** The ids of the projects that set anything of their own, in the order they were set up. */
export function overridingProjectIds({ projects }: SandboxSettings): string[] {
  return Object.entries(projects)
    .filter(([, limits]) => overridesDefault(limits))
    .map(([id]) => id);
}

function parseLimits(stored: unknown): ProjectLimits {
  const write = toFields(toFields(stored).write);
  const network = toFields(toFields(stored).network);
  return {
    write: { mode: toMode(write.mode), folders: toTexts(write.folders) },
    network: { mode: toMode(network.mode), domains: toTexts(network.domains) },
  };
}

function toMode(stored: unknown): SandboxMode | undefined {
  return SANDBOX_MODES.find((known) => known === stored);
}

function toTexts(stored: unknown): string[] {
  return Array.isArray(stored) ? stored.filter((text): text is string => typeof text === "string") : [];
}
