const WORKSPACE_PATHNAME = "/";

type WorkspaceFocus = {
  workspaceId?: string;
  sessionId?: string;
  tabId?: string;
};

/**
 * Parses one app navigation path and resolves optional workspace/session focus metadata.
 */
export function parseWorkspacePath(path: string): WorkspaceFocus {
  const [pathname = "", search = ""] = path.split("?");
  if (pathname !== WORKSPACE_PATHNAME) {
    return {};
  }

  const params = new URLSearchParams(search);
  const workspaceId = params.get("workspaceId")?.trim();
  const sessionId = params.get("sessionId")?.trim();
  const tabId = params.get("tabId")?.trim();

  return {
    workspaceId: workspaceId && workspaceId.length > 0 ? workspaceId : undefined,
    sessionId: sessionId && sessionId.length > 0 ? sessionId : undefined,
    tabId: tabId && tabId.length > 0 ? tabId : undefined,
  };
}
