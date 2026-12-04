const WORKSPACE_FILE_PROTOCOL_URL = "yishan-file://workspace-file";

/** Builds the main-process protocol URL that serves one workspace file (images, PDFs, media). */
export function buildWorkspaceFileUrl(params: { workspaceWorktreePath: string; relativePath: string }) {
  const search = new URLSearchParams({
    workspaceWorktreePath: params.workspaceWorktreePath,
    relativePath: params.relativePath,
  });
  return `${WORKSPACE_FILE_PROTOCOL_URL}?${search.toString()}`;
}
