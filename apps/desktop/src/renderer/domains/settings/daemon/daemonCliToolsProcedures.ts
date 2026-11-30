import { call } from "@renderer/rpc";
import type { Status } from "@shared/contracts/generated/daemon";

/**
 * The daemon's `cliTools` namespace. Install/uninstall run in the daemon and
 * can take minutes (npm installs); the default RPC timeout is 30s, so these
 * calls get an explicit long budget.
 */

/** One CLI tool detection result from the daemon. */
export type CLIToolStatus = Status;

/** The managed CLI tools the daemon can install and uninstall. */
export type ManagedCliToolId = "yishan" | "pi";

const CLI_TOOL_INSTALL_RPC_TIMEOUT_MS = 6 * 60_000;

/** Lists the CLI tools' statuses; `forceRefresh` makes the daemon detect them again. */
export function listCLIToolStatuses(forceRefresh = false): Promise<CLIToolStatus[]> {
  return call("cliTools.listStatuses", forceRefresh ? { refresh: true } : {});
}

/** Installs one managed CLI tool and returns its fresh status. */
export async function installCliTool(toolId: ManagedCliToolId): Promise<CLIToolStatus> {
  const { status } = await call("cliTools.install", { toolId }, CLI_TOOL_INSTALL_RPC_TIMEOUT_MS);
  return status;
}

/** Uninstalls one managed CLI tool and returns its fresh status. */
export async function uninstallCliTool(toolId: ManagedCliToolId): Promise<CLIToolStatus> {
  const { status } = await call("cliTools.uninstall", { toolId }, CLI_TOOL_INSTALL_RPC_TIMEOUT_MS);
  return status;
}
