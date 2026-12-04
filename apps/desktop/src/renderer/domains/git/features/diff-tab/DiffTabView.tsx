import { Box } from "@mui/material";
import { openWorkspaceFile } from "@renderer/domains/files";
import { diffSessionStore } from "../../state/diffSessionStore";
import { FileDiffViewer } from "./FileDiffViewer";
import { MultiFileDiffViewer } from "./MultiFileDiffViewer";

type DiffTabViewProps = {
  sessionKey: string;
  active: boolean;
};

/** The content of one diff tab, read from its diff session. It stays mounted while the tab is hidden. */
export function DiffTabView({ sessionKey, active }: DiffTabViewProps) {
  const session = diffSessionStore((state) => state.sessions[sessionKey]);
  if (!session) return null;

  const openFileFromDiff = (filePath: string) =>
    openWorkspaceFile({ workspaceId: session.workspaceId, path: filePath, isPreview: true });

  return (
    <Box sx={{ position: "absolute", inset: 0, display: active ? "flex" : "none", flexDirection: "column" }}>
      {session.files && session.files.length > 0 ? (
        <MultiFileDiffViewer files={session.files} onOpenFile={openFileFromDiff} />
      ) : (
        <FileDiffViewer
          filePath={session.path}
          oldContent={session.oldContent}
          newContent={session.newContent}
          onOpenFile={openFileFromDiff}
        />
      )}
    </Box>
  );
}
