import { IconButton, ListItemText, Menu, MenuItem, Tooltip } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis } from "react-icons/lu";

export type SettingsRowMenuItem = {
  key: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Removes or deletes: shown in red, at the end of the list. */
  destructive?: boolean;
};

/**
 * The "⋯" menu at the end of a settings row, holding the row's less frequent actions. A row shows at most two
 * buttons; the rest, and every destructive action, go here. Renders nothing when there is nothing to hold.
 */
export function SettingsRowMenu({ items }: { items: readonly SettingsRowMenuItem[] }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (items.length === 0) return null;
  const label = t("common.actions.more");

  return (
    <>
      <Tooltip title={label}>
        <IconButton size="small" aria-label={label} onClick={(event) => setAnchor(event.currentTarget)}>
          <LuEllipsis size={16} />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {[...items.filter((item) => !item.destructive), ...items.filter((item) => item.destructive)].map((item) => (
          <MenuItem
            key={item.key}
            disabled={item.disabled}
            onClick={() => {
              setAnchor(null);
              item.onClick();
            }}
            sx={item.destructive ? { color: "error.main" } : undefined}
          >
            <ListItemText>{item.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
