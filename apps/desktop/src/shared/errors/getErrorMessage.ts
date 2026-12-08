import { getErrorMessage } from "@yishan-io/core";

/** Message of an unknown thrown value; the one copy lives in `@yishan-io/core`. */
export { getErrorMessage };

/** Returns true when one daemon/workspace RPC failed because the workspace is not open yet. */
export function isWorkspaceNotFoundError(error: unknown): boolean {
  return /workspace not found/i.test(getErrorMessage(error));
}

/** Returns true when a file read failed because the file does not exist. */
export function isFileNotFoundError(error: unknown): boolean {
  const message = getErrorMessage(error).toLowerCase();
  return (
    message.includes("no such file") ||
    message.includes("not exist") ||
    message.includes("enoent") ||
    message.includes("not a directory") ||
    message.includes("notdir") ||
    message.includes("cannot find the file") ||
    message.includes("cannot find the path")
  );
}
