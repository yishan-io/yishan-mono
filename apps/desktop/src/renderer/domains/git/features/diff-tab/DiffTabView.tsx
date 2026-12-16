import { Box } from "@mui/material";
import { useDiffQuestions } from "@renderer/app/contracts/diffQuestions";
import { openWorkspaceFile } from "@renderer/domains/files";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { diffSessionStore } from "../../state/diffSessionStore";
import { DiffAskButton } from "./DiffAskButton";
import { FileDiffViewer } from "./FileDiffViewer";
import { MultiFileDiffViewer } from "./MultiFileDiffViewer";

type DiffTabViewProps = {
  sessionKey: string;
  active: boolean;
};

/**
 * The content of one diff tab, read from its diff session. It stays mounted while the tab is hidden.
 * Selected lines can be quoted into a chat, or asked about aside; those questions show in a panel at the right.
 */
export function DiffTabView({ sessionKey, active }: DiffTabViewProps) {
  const session = diffSessionStore((state) => state.sessions[sessionKey]);
  const diffQuestions = useDiffQuestions();
  const [selected, setSelected] = useState<SideQuestionQuote | null>(null);
  const [diffArea, setDiffArea] = useState<HTMLElement | null>(null);
  if (!session) return null;

  const openFileFromDiff = (filePath: string) =>
    openWorkspaceFile({ workspaceId: session.workspaceId, path: filePath, isPreview: true });
  const onSelectLines = diffQuestions ? setSelected : undefined;
  const target = { diffKey: sessionKey, workspaceId: session.workspaceId };
  const Panel = diffQuestions?.Panel;

  return (
    <Box sx={{ position: "absolute", inset: 0, display: active ? "flex" : "none" }}>
      {/* The panel stands beside the diff or covers it by the width of this container. */}
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", position: "relative", containerType: "inline-size" }}>
        <Box ref={setDiffArea} sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          {session.files && session.files.length > 0 ? (
            <MultiFileDiffViewer files={session.files} onOpenFile={openFileFromDiff} onSelectLines={onSelectLines} />
          ) : (
            <FileDiffViewer
              filePath={session.path}
              oldContent={session.oldContent}
              newContent={session.newContent}
              onOpenFile={openFileFromDiff}
              onSelectLines={onSelectLines}
            />
          )}
        </Box>
        {Panel ? <Panel {...target} /> : null}
      </Box>
      {active && selected && diffArea && diffQuestions ? (
        <DiffAskButton
          container={diffArea}
          selection={selected}
          onAskInChat={() => {
            diffQuestions.askInChat(target, selected);
            setSelected(null);
          }}
          onAskAside={() => {
            diffQuestions.ask(target, selected);
            setSelected(null);
          }}
        />
      ) : null}
    </Box>
  );
}
