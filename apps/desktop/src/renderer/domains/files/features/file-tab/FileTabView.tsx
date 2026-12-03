import { Box } from "@mui/material";
import { externalAppPreference, usePreference } from "@renderer/domains/preferences";
import { useWorkspace } from "@renderer/domains/workspace";
import { copyToClipboard } from "@renderer/platform/clipboard";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { UnsupportedFileView } from "@renderer/ui/file/UnsupportedFileView";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SYSTEM_FILE_MANAGER_APP_ID, findExternalAppPreset } from "../../externalApps";
import { saveFileSession } from "../../fileSessionFlows";
import { fileSessionStore } from "../../state/fileSessionStore";
import { buildWorkspaceFileUrl } from "../../workspaceFileUrl";
import { FileEditor } from "../file-editor/FileEditor";
import { MediaPreview } from "./MediaPreview";

type FileTabViewProps = {
  sessionKey: string;
  active: boolean;
};

/**
 * The content of one file tab, read from its file session: the editor (or the
 * "cannot show this file" view) for a file, the player for media. It stays
 * mounted while the tab is hidden so editor state survives tab switches.
 */
export function FileTabView({ sessionKey, active }: FileTabViewProps) {
  const { t } = useTranslation();
  const session = fileSessionStore((state) => state.sessions[sessionKey]);
  const worktreePath = useWorkspace(session?.workspaceId ?? "")?.localPath;
  const lastUsedAppId = usePreference(externalAppPreference)?.lastUsedId;
  const externalApp = lastUsedAppId ? findExternalAppPreset(lastUsedAppId) : null;
  const externalAppLabel = externalApp
    ? t("files.actions.openInExternalAppQuick", { app: externalApp.label })
    : t("files.preview.openExternal");

  const openExternalApp = useCallback(
    async (filePath: string) => {
      if (!worktreePath) return;
      try {
        await getDesktopHostBridge().apps.openEntry({
          workspaceWorktreePath: worktreePath,
          appId: lastUsedAppId ?? SYSTEM_FILE_MANAGER_APP_ID,
          relativePath: filePath,
        });
      } catch (error) {
        console.error("Failed to open workspace file externally", error);
      }
    },
    [worktreePath, lastUsedAppId],
  );

  if (!session) return null;
  const shared = {
    onCopyPath: copyToClipboard,
    onOpenExternalApp: openExternalApp,
    openExternalAppLabel: externalAppLabel,
  };

  let content: React.ReactNode;
  if (session.view === "media") {
    content = (
      <MediaPreview
        path={session.path}
        url={
          worktreePath ? buildWorkspaceFileUrl({ workspaceWorktreePath: worktreePath, relativePath: session.path }) : ""
        }
        {...shared}
      />
    );
  } else if (session.unsupported) {
    content = (
      <UnsupportedFileView path={session.path} reason={session.unsupported === "size" ? "size" : "type"} {...shared} />
    );
  } else {
    content = (
      <FileEditor
        workspaceId={session.workspaceId}
        path={session.path}
        content={session.content}
        worktreePath={worktreePath}
        isDeleted={session.isDeleted}
        isIgnored={session.isIgnored}
        onContentChange={(next) => fileSessionStore.getState().setContent(sessionKey, next)}
        onSave={(next) => saveFileSession(sessionKey, next)}
        {...shared}
      />
    );
  }

  return (
    <Box sx={{ position: "absolute", inset: 0, display: active ? "flex" : "none", flexDirection: "column" }}>
      {content}
    </Box>
  );
}
