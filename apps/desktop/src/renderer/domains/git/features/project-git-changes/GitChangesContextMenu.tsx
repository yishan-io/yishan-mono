import { Divider, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { resolveWorkspaceAbsolutePath } from "@renderer/domains/files";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { LuCopy, LuCornerUpLeft } from "react-icons/lu";
import { type ChangesMenuState, useChangesList } from "./ChangesListContext";
import { getTrackAction } from "./projectGitChangesSections";

type Props = {
  /** What was right-clicked; null while closed. */
  menu: ChangesMenuState | null;
  onClose: () => void;
};

/** The context menu of one changed file. */
export function GitChangesContextMenu({ menu, onClose }: Props) {
  const { readOnly, worktreePath, toggleStaged, revert } = useChangesList();
  const sectionId = menu?.sectionId ?? "";
  const path = menu?.file.path ?? "";
  const { verb, Icon } = getTrackAction(sectionId);
  const select = (run: () => void) => () => {
    if (menu) run();
    onClose();
  };
  const copy = async (text: string) => {
    try {
      await writeClipboardText(text);
    } catch (error) {
      console.error("Failed to copy changed file path", error);
    }
  };

  return (
    <Menu
      open={Boolean(menu)}
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={menu ? { top: menu.top, left: menu.left } : undefined}
    >
      {!readOnly && sectionId !== "staged" ? (
        <MenuItem onClick={select(() => revert([path]))}>
          <ListItemIcon>
            <LuCornerUpLeft size={14} />
          </ListItemIcon>
          <ListItemText>Discard</ListItemText>
        </MenuItem>
      ) : null}
      {readOnly ? null : (
        <MenuItem onClick={select(() => toggleStaged(sectionId, [path]))}>
          <ListItemIcon>
            <Icon size={14} />
          </ListItemIcon>
          <ListItemText>{verb}</ListItemText>
        </MenuItem>
      )}
      {readOnly ? null : <Divider component="li" />}
      {worktreePath ? (
        <MenuItem onClick={select(() => void copy(resolveWorkspaceAbsolutePath(worktreePath, path)))}>
          <ListItemIcon>
            <LuCopy size={14} />
          </ListItemIcon>
          <ListItemText>Copy File Path</ListItemText>
        </MenuItem>
      ) : null}
      <MenuItem onClick={select(() => void copy(path))}>
        <ListItemIcon>
          <LuCopy size={14} />
        </ListItemIcon>
        <ListItemText>Copy Relative Path</ListItemText>
      </MenuItem>
    </Menu>
  );
}
