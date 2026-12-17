import { Box, ButtonBase, Typography } from "@mui/material";
import type { GitChangeFile } from "@yishan-io/core/git";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { ChangeMenu } from "./ChangeMenu";
import { ChangeRow, ROW_INDENT } from "./ChangeRow";
import { ChangesListContext, type ChangesListContextValue, type ChangesMenuState } from "./ChangesListContext";
import { ChangesSectionHeader } from "./ChangesSectionHeader";
import { buildChangeRows, type ChangesView, orderFiles } from "./changeRows";
import type { ChangesSection } from "./changesSections";
import { useChangesInteractions } from "./useChangesInteractions";

type Props = {
  sections: ChangesSection[];
  /** Absolute worktree root used to build attachable drag payloads (e.g. for the chat composer). */
  worktreePath?: string;
  readOnly?: boolean;
  view?: ChangesView;
  onSelectFile: (file: GitChangeFile) => void;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  onRevert: (paths: string[]) => void;
};

function toggleIn(previous: Set<string>, key: string) {
  const next = new Set(previous);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

type FolderRowProps = { name: string; depth: number; count: number; collapsed: boolean; onToggle: () => void };

/** One folder of the tree: a chevron and its name, with the file count while folded. */
function FolderRow({ name, depth, count, collapsed, onToggle }: FolderRowProps) {
  const { t } = useTranslation();
  return (
    <ButtonBase
      onClick={onToggle}
      aria-label={collapsed ? t("files.git.expandFolder", { name }) : t("files.git.collapseFolder", { name })}
      sx={{
        width: "100%",
        minHeight: 26,
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        justifyContent: "flex-start",
        pl: `${6 + depth * ROW_INDENT}px`,
        pr: 0.75,
        borderRadius: 1,
        color: "text.secondary",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      {collapsed ? <LuChevronRight size={12} /> : <LuChevronDown size={12} />}
      <Typography noWrap title={name} sx={{ flex: 1, minWidth: 0, fontSize: 12, textAlign: "left" }}>
        {name}
      </Typography>
      {collapsed ? <Typography sx={{ fontSize: 12, flexShrink: 0 }}>{count}</Typography> : null}
    </ButtonBase>
  );
}

/** Renders grouped git sections as a flat list or a folder tree, and supports selecting diff rows. */
export function ChangesList({
  sections,
  worktreePath,
  readOnly = false,
  view = "list",
  onSelectFile,
  onStage,
  onUnstage,
  onRevert,
}: Props) {
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(new Set());
  const [collapsedFolderKeys, setCollapsedFolderKeys] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<ChangesMenuState | null>(null);
  const orderedSections = useMemo(
    () => sections.map((section) => ({ ...section, files: orderFiles(section.files, view) })),
    [sections, view],
  );
  const interactions = useChangesInteractions({
    sections: orderedSections,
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
  const visibleSections = orderedSections.filter((section) => section.files.length > 0);

  const toggleSection = useCallback((id: string) => setCollapsedSectionIds((previous) => toggleIn(previous, id)), []);
  const toggleFolder = useCallback((key: string) => setCollapsedFolderKeys((previous) => toggleIn(previous, key)), []);

  return (
    <ChangesListContext.Provider value={contextValue}>
      <Box
        data-testid="changes-list-root"
        // Keeps a few rows in view however long the scope list above grows.
        sx={{ flex: 1, minWidth: 0, minHeight: 96, px: 1, pb: 1, overflowY: "auto", overflowX: "hidden" }}
      >
        {visibleSections.map((section) => {
          // A whole-branch or one-commit view has one section, already named by the selected scope.
          const isCollapsed = !readOnly && collapsedSectionIds.has(section.id);
          return (
            <Box
              key={section.id}
              data-testid={`changes-section-${section.id}`}
              onDragOver={readOnly ? undefined : (event) => handleSectionDragOver(event, section.id)}
              onDrop={readOnly ? undefined : (event) => handleSectionDrop(event, section.id)}
              sx={{
                mb: readOnly ? 0 : 1,
                borderRadius: 1,
                outline: !readOnly && dragOverSectionId === section.id ? 1 : 0,
                outlineColor: "primary.main",
              }}
            >
              {readOnly ? null : (
                <ChangesSectionHeader
                  section={section}
                  isCollapsed={isCollapsed}
                  onToggle={() => toggleSection(section.id)}
                />
              )}
              {isCollapsed
                ? null
                : buildChangeRows(section.files, view, section.id, collapsedFolderKeys).map((row) =>
                    row.kind === "dir" ? (
                      <FolderRow
                        key={row.key}
                        name={row.name}
                        depth={row.depth}
                        count={row.count}
                        collapsed={row.collapsed}
                        onToggle={() => toggleFolder(row.key)}
                      />
                    ) : (
                      <ChangeRow
                        key={`${section.id}-${row.file.path}`}
                        file={row.file}
                        section={section}
                        depth={row.depth}
                        dir={row.dir}
                      />
                    ),
                  )}
            </Box>
          );
        })}
        <ChangeMenu menu={menu} onClose={() => setMenu(null)} />
      </Box>
    </ChangesListContext.Provider>
  );
}
