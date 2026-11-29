import { request } from "@renderer/rpc";

/**
 * The daemon's `cliTools` namespace. Install/uninstall run in the daemon and
 * can take minutes (npm installs); the default RPC timeout is 30s, so these
 * calls get an explicit long budget.
 */

export type CLIToolStatus = {
  toolId: string;
  category: string;
  label: string;
  installed: boolean;
  version?: string;
  authenticated?: boolean;
  account?: string;
  statusDetail: string;
  supportsToggle?: boolean;
  resolvedPath?: string;
  managedInstall?: boolean;
  latestVersion?: string;
};

/** The managed CLI tools the daemon can install and uninstall. */
export type ManagedCliToolId = "yishan" | "pi";

const CLI_TOOL_INSTALL_RPC_TIMEOUT_MS = 6 * 60_000;

/** Lists the CLI tools' statuses; `forceRefresh` makes the daemon detect them again. */
export function listCLIToolStatuses(forceRefresh = false): Promise<CLIToolStatus[]> {
  return request("cliTools.listStatuses", forceRefresh ? { refresh: true } : {});
}

/** Installs one managed CLI tool and returns its fresh status. */
export async function installCliTool(toolId: ManagedCliToolId): Promise<CLIToolStatus | undefined> {
  const { status } = await request<{ status?: CLIToolStatus }>(
    "cliTools.install",
    { toolId },
    CLI_TOOL_INSTALL_RPC_TIMEOUT_MS,
  );
  return status;
}

/** Uninstalls one managed CLI tool and returns its fresh status. */
export async function uninstallCliTool(toolId: ManagedCliToolId): Promise<CLIToolStatus | undefined> {
  const { status } = await request<{ status?: CLIToolStatus }>(
    "cliTools.uninstall",
    { toolId },
    CLI_TOOL_INSTALL_RPC_TIMEOUT_MS,
  );
  return status;
}
