import type { GitCommit, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import type { DiffSource } from "@yishan-io/core/git";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, StyleSheet, View } from "react-native";

import type { ChangeEntry, ChangesView } from "@/changes/changeList";
import type { WorkspaceSheet } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BranchPanel from "@/views/sheets/BranchPanel";
import ChangesPanel from "@/views/sheets/ChangesPanel";
import CommitPanel from "@/views/sheets/CommitPanel";
import FileDiffPanel from "@/views/sheets/FileDiffPanel";
import SheetHeader, { Segments } from "@/views/sheets/SheetHeader";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord;
  sheet: WorkspaceSheet | null;
  onShow: (sheet: WorkspaceSheet | null) => void;
};

type OpenFile = { files: ChangeEntry[]; index: number; source: DiffSource };

const SHEETS: readonly WorkspaceSheet[] = ["changes", "branch"];

/** The sheet over the workspace: changes with commits and file diffs, or the branch and pull request. Swipe down closes it. */
export default function WorkspaceSheetView({ nodeId, workspace, sheet, onShow }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [view, setView] = useState<ChangesView>("all");
  const [openCommit, setOpenCommit] = useState<GitCommit | null>(null);
  const [openFile, setOpenFile] = useState<OpenFile | null>(null);
  const tabs = SHEETS.map((value) => ({ value, label: t(`workspace.sheet.${value}`) }));
  const close = () => {
    setOpenFile(null);
    setOpenCommit(null);
    onShow(null);
  };

  const showFile = (files: ChangeEntry[], index: number, source: DiffSource) => setOpenFile({ files, index, source });

  return (
    <Modal
      visible={sheet !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={close}
    >
      <View style={[styles.sheet, { backgroundColor: tokens.colors.backgroundApp }]}>
        {sheet === "changes" && openFile ? (
          <FileDiffPanel
            nodeId={nodeId}
            workspaceId={workspace.id}
            {...openFile}
            commitShortHash={openCommit?.shortHash}
            onIndexChange={(index) => setOpenFile({ ...openFile, index })}
            onBack={() => setOpenFile(null)}
            onClose={close}
          />
        ) : sheet === "changes" && openCommit ? (
          <CommitPanel commit={openCommit} onOpenFile={showFile} onBack={() => setOpenCommit(null)} onClose={close} />
        ) : (
          <>
            <SheetHeader onClose={close}>
              <Segments options={tabs} value={sheet ?? "changes"} onChange={onShow} />
            </SheetHeader>
            {sheet === "branch" ? (
              <BranchPanel nodeId={nodeId} workspace={workspace} />
            ) : (
              <ChangesPanel
                nodeId={nodeId}
                workspace={workspace}
                view={view}
                onViewChange={setView}
                onOpenFile={showFile}
                onOpenCommit={setOpenCommit}
              />
            )}
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingTop: 8 },
});
