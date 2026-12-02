import { Box, ButtonBase, Typography } from "@mui/material";
import { useCallback, useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { ChangesListContext, type ChangesListContextValue, type ChangesMenuState } from "./ChangesListContext";
import { GitChangesContextMenu } from "./GitChangesContextMenu";
import { GitChangesFileRow } from "./GitChangesFileRow";
import { GitChangesSectionHeader } from "./GitChangesSectionHeader";
import type { ProjectGitChangeItem, ProjectGitChangesSection } from "./ProjectGitChangesList.types";
import { getFolderCollapseKey, groupByFolder } from "./projectGitChangesSections";
import { useProjectGitChangesListInteractions } from "./useProjectGitChangesListInteractions";

export type {
  ProjectGitChangeItem,
  ProjectGitChangeKind,
  ProjectGitChangesSection,
} from "./ProjectGitChangesList.types";

type Props = {
  sections: ProjectGitChangesSection[];
  /** Absolute worktree root used to build attachable drag payloads (e.g. for the chat composer). */
  worktreePath?: string;
  readOnly?: boolean;
  onSelectFile: (file: ProjectGitChangeItem) => void;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  onRevert: (paths: string[]) => void;
};

/** Renders grouped git sections and supports selecting one diff row. */
export function ProjectGitChangesList({
  sections,
  worktreePath,
  readOnly = false,
  onSelectFile,
  onStage,
  onUnstage,
  onRevert,
}: Props) {
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(new Set());
  const [collapsedFolderKeys, setCollapsedFolderKeys] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<ChangesMenuState | null>(null);
  const interactions = useProjectGitChangesListInteractions({
    sections,
    worktreePath,
    onSelectFile,
    onStage,
    onUnstage,
  });
  const { dragOverSectionId, handleSectionDragOver, handleSectionDrop } = interactions;
  const contextValue: ChangesListContextValue = {
    readOnly,
    worktreePath,
    interactions,
    toggleStaged: (sectionId, paths) => (sectionId === "staged" ? onUnstage(paths) : onStage(paths)),
    revert: onRevert,
    openMenu: setMenu,
  };
  const visibleSections = sections.filter((section) => section.files.length > 0);

  const toggleSection = useCallback((sectionId: string) => {
    setCollapsedSectionIds((previous) => {
      const next = new Set(previous);

      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }

      return next;
    });
  }, []);

  const toggleFolder = useCallback((sectionId: string, folder: string) => {
    const folderCollapseKey = getFolderCollapseKey(sectionId, folder);
    setCollapsedFolderKeys((previous) => {
      const next = new Set(previous);

      if (next.has(folderCollapseKey)) {
        next.delete(folderCollapseKey);
      } else {
        next.add(folderCollapseKey);
      }

      return next;
    });
  }, []);

  return (
    <ChangesListContext.Provider value={contextValue}>
      <Box
        data-testid="changes-list-root"
        sx={{ flex: 1, minWidth: 0, minHeight: 0, px: 1.5, py: 1, overflowY: "auto", overflowX: "hidden" }}
      >
        {visibleSections.map((section) => {
          const groupedFolders = groupByFolder(section.files);
          const isCollapsed = collapsedSectionIds.has(section.id);

          return (
            <Box
              key={section.id}
              data-testid={`changes-section-${section.id}`}
              onDragOver={readOnly ? undefined : (event) => handleSectionDragOver(event, section.id)}
              onDrop={readOnly ? undefined : (event) => handleSectionDrop(event, section.id)}
              sx={{
                mb: 1.5,
                borderRadius: 1,
                outline: !readOnly && dragOverSectionId === section.id ? 1 : 0,
                outlineColor: "primary.main",
              }}
            >
              <GitChangesSectionHeader
                section={section}
                isCollapsed={isCollapsed}
                onToggle={() => toggleSection(section.id)}
              />

              {isCollapsed
                ? null
                : groupedFolders.map((group) => {
                    const canFoldFolder = section.id === "untracked" && group.folder !== ".";
                    const folderCollapseKey = getFolderCollapseKey(section.id, group.folder);
                    const isFolderCollapsed = canFoldFolder && collapsedFolderKeys.has(folderCollapseKey);

                    return (
                      <Box key={`${section.id}-${group.folder}`} sx={{ mb: 0.5 }}>
                        {group.folder === "." ? null : (
                          <Box
                            sx={{
                              height: 30,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              color: "text.secondary",
                              minWidth: 0,
                            }}
                          >
                            <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, flex: 1 }}>
                              {canFoldFolder ? (
                                <ButtonBase
                                  onClick={() => toggleFolder(section.id, group.folder)}
                                  aria-label={
                                    isFolderCollapsed
                                      ? `Expand folder ${group.folder}`
                                      : `Collapse folder ${group.folder}`
                                  }
                                  sx={{
                                    width: 18,
                                    height: 18,
                                    mr: 0.5,
                                    color: "text.secondary",
                                    borderRadius: 0.5,
                                    flexShrink: 0,
                                  }}
                                >
                                  {isFolderCollapsed ? <LuChevronRight size={12} /> : <LuChevronDown size={12} />}
                                </ButtonBase>
                              ) : null}
                              <Typography
                                variant="body2"
                                title={group.folder}
                                sx={{
                                  fontSize: 12,
                                  flex: 1,
                                  minWidth: 0,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {group.folder}
                              </Typography>
                            </Box>
                            <Typography variant="body2" sx={{ ml: 1, flexShrink: 0, fontSize: 12 }}>
                              {group.files.length}
                            </Typography>
                          </Box>
                        )}

                        {isFolderCollapsed ? null : (
                          <Box
                            sx={group.folder === "." ? undefined : { borderLeft: 1, borderColor: "divider", ml: 0.75 }}
                          >
                            {group.files.map((file) => (
                              <GitChangesFileRow key={`${section.id}-${file.path}`} file={file} section={section} />
                            ))}
                          </Box>
                        )}
                      </Box>
                    );
                  })}
            </Box>
          );
        })}
        <GitChangesContextMenu menu={menu} onClose={() => setMenu(null)} />
      </Box>
    </ChangesListContext.Provider>
  );
}
