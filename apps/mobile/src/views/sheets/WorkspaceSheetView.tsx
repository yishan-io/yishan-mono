import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import type { DiffSource } from "@yishan-io/core/git";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, StyleSheet, View } from "react-native";

import type { ChangeEntry, ChangeFilter } from "@/changes/changeList";
import type { WorkspaceSheet } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BranchPanel from "@/views/sheets/BranchPanel";
import ChangesPanel from "@/views/sheets/ChangesPanel";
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

/** The sheet over the workspace: changes with file diffs, or the branch and pull request. Swipe down closes it. */
export default function WorkspaceSheetView({ nodeId, workspace, sheet, onShow }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [filter, setFilter] = useState<ChangeFilter>("all");
  const [openFile, setOpenFile] = useState<OpenFile | null>(null);
  const tabs = SHEETS.map((value) => ({ value, label: t(`workspace.sheet.${value}`) }));
  const close = () => {
    setOpenFile(null);
    onShow(null);
  };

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
            onIndexChange={(index) => setOpenFile({ ...openFile, index })}
            onBack={() => setOpenFile(null)}
            onClose={close}
          />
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
                filter={filter}
                onFilterChange={setFilter}
                onOpenFile={(files, index, source) => setOpenFile({ files, index, source })}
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
