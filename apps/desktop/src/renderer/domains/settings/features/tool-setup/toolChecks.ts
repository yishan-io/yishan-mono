import type { Status } from "@yishan-io/core/daemon/generated";

/** The tools the setup page checks, by their `cliTools.listStatuses` tool id. */
export type SetupToolId = "git" | "github" | "claude" | "yishan";

/** Where one tool stands: `unknown` until its status has loaded. */
export type ToolCheckState = "ready" | "missing" | "loggedOut" | "unknown";

/** One command the user runs to set a tool up. */
export type SetupStep = { kind: "install" | "login"; command: string };

export type ToolCheck = {
  toolId: SetupToolId;
  required: boolean;
  state: ToolCheckState;
  version?: string;
  account?: string;
  /** Yishan installed it, so it may also uninstall it. */
  managedInstall?: boolean;
  /** What is left to do, in order; empty when the tool is ready or its state is unknown. */
  steps: SetupStep[];
};

type ToolSpec = {
  toolId: SetupToolId;
  required: boolean;
  /** Yishan checks the login only where the tool reports it itself (`gh auth status`). */
  checksLogin: boolean;
  /** The command that installs it; none when Yishan installs it itself. */
  install?: { darwin: string; linux: string };
  /** Run after installing, or when the tool reports it is logged out. */
  login?: string;
};

const TOOL_SPECS: ToolSpec[] = [
  {
    toolId: "git",
    required: true,
    checksLogin: false,
    install: { darwin: "xcode-select --install", linux: "sudo apt install git" },
  },
  {
    toolId: "github",
    required: true,
    checksLogin: true,
    install: { darwin: "brew install gh", linux: "sudo apt install gh" },
    login: "gh auth login",
  },
  {
    toolId: "claude",
    required: false,
    // Claude Code keeps its own login; Yishan does not read it, so the page only says how to sign in.
    checksLogin: false,
    install: {
      darwin: "curl -fsSL https://claude.ai/install.sh | bash",
      linux: "curl -fsSL https://claude.ai/install.sh | bash",
    },
    login: "claude",
  },
  {
    // Yishan's own command line tool; the setup page installs it with a button.
    toolId: "yishan",
    required: false,
    checksLogin: false,
  },
];

/** The setup page's checks, in display order, from the daemon's CLI tool statuses. */
export function toToolChecks(statuses: Status[] | undefined, platform: NodeJS.Platform): ToolCheck[] {
  return TOOL_SPECS.map((spec) =>
    toToolCheck(
      spec,
      statuses?.find((status) => status.toolId === spec.toolId),
      platform,
    ),
  );
}

/** True when every required tool is ready, so the user can continue. */
export function areRequiredToolsReady(checks: ToolCheck[]): boolean {
  return checks.every((check) => !check.required || check.state === "ready");
}

function toToolCheck(spec: ToolSpec, status: Status | undefined, platform: NodeJS.Platform): ToolCheck {
  const base = {
    toolId: spec.toolId,
    required: spec.required,
    version: status?.version,
    account: status?.account,
    managedInstall: status?.managedInstall,
  };
  const login: SetupStep[] = spec.login ? [{ kind: "login", command: spec.login }] : [];
  if (!status) return { ...base, state: "unknown", steps: [] };
  if (!status.installed) {
    if (!spec.install) return { ...base, state: "missing", steps: [] };
    const install = platform === "darwin" ? spec.install.darwin : spec.install.linux;
    return { ...base, state: "missing", steps: [{ kind: "install", command: install }, ...login] };
  }

  if (spec.checksLogin && status.authenticated !== true) return { ...base, state: "loggedOut", steps: login };
  return { ...base, state: "ready", steps: [] };
}
