import { type Preference, toFields } from "@renderer/domains/preferences";

const PREFIX_MODES = ["none", "user", "custom"] as const;

/** Where the prefix of new branches comes from: nowhere, the git user name, or the custom prefix. */
export type GitBranchPrefixMode = (typeof PREFIX_MODES)[number];

type WorkspaceSettings = {
  isDefaultContextEnabled: boolean;
  prefixMode: GitBranchPrefixMode;
  customPrefix: string;
  /** Read by the daemon: send failed checks of an agent's pull request to that agent once. */
  isAutoFixEnabled: boolean;
};

/** The defaults for creating projects and workspaces. */
export const workspacePreference: Preference<WorkspaceSettings> = {
  key: "workspace.settings",
  parse: (stored) => {
    const { isDefaultContextEnabled, prefixMode, customPrefix, isAutoFixEnabled } = toFields(stored);
    return {
      isDefaultContextEnabled: isDefaultContextEnabled !== false,
      prefixMode: PREFIX_MODES.find((mode) => mode === prefixMode) ?? "none",
      customPrefix: typeof customPrefix === "string" ? customPrefix : "",
      isAutoFixEnabled: isAutoFixEnabled !== false,
    };
  },
};
