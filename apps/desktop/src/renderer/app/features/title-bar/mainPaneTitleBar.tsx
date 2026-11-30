import { MenuItem, TextField } from "@mui/material";
import { projectPath } from "@renderer/domains/project";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { HiCubeTransparent, HiOutlineCube } from "react-icons/hi2";
import { LuFolder } from "react-icons/lu";

/** Resolves the workspace displayed as local in the left pane for a project. */
export function resolvePrimaryWorkspaceId(project: ProjectWithWorkspaces | undefined, workspaces: WorkspaceRecord[]) {
  const preferredProjectPath = project ? projectPath(project) : "";
  if (!project || !preferredProjectPath) {
    return undefined;
  }

  return workspaces.find(
    (workspace) =>
      workspace.projectId === project.id &&
      workspace.kind !== "primary" &&
      workspace.localPath.trim() === preferredProjectPath,
  )?.id;
}

/** Renders the same workspace kind icon used by left-pane workspace rows. */
export function renderWorkspaceKindIcon(
  workspace: WorkspaceRecord | undefined,
  isPrimaryWorkspace: boolean,
  size: number,
) {
  if (isFolderWorkspace(workspace)) {
    return <LuFolder size={size} />;
  }

  if (workspace?.kind === "primary" || isPrimaryWorkspace) {
    return <HiOutlineCube size={size} />;
  }

  return <HiCubeTransparent size={size} />;
}

type MenuSearchFieldProps = {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
};

/** Renders a compact search TextField used inside a Menu header row. */
export function MenuSearchField({ placeholder, value, onChange }: MenuSearchFieldProps) {
  return (
    <MenuItem disableGutters sx={{ px: 1, py: 0.5, cursor: "default" }}>
      <TextField
        autoFocus
        fullWidth
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        slotProps={{ htmlInput: { "aria-label": placeholder } }}
        sx={{
          "& .MuiInputBase-root": { minHeight: 28 },
          "& .MuiInputBase-input": { py: 0.5, fontSize: 13 },
        }}
      />
    </MenuItem>
  );
}
