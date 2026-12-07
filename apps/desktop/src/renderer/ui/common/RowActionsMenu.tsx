import { ListItemIcon, ListItemText, Menu, MenuItem, type SxProps, type Theme } from "@mui/material";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis } from "react-icons/lu";
import { TooltipIconButton } from "./TooltipIconButton";

export type RowActionsMenuItem = {
  key: string;
  label: string;
  onClick: () => void;
  /** A 14px icon before the label. */
  icon?: ReactNode;
  disabled?: boolean;
  /** Removes or deletes: shown in red, at the end of the list. */
  destructive?: boolean;
};

type Props = {
  items: readonly RowActionsMenuItem[];
  /** Names the "⋯" button; defaults to "More actions". */
  label?: string;
  disabled?: boolean;
  /** Places the "⋯" button, e.g. absolutely in a card's corner. */
  sx?: SxProps<Theme>;
};

/**
 * The "⋯" menu at the end of a row, card or pane header, holding its less frequent actions. A row shows at most two
 * buttons; the rest, and every destructive action, go here. Renders nothing when there is nothing to hold.
 */
export function RowActionsMenu({ items, label, disabled, sx }: Props) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (items.length === 0) return null;
  const buttonLabel = label ?? t("common.actions.more");
  const ordered = [...items.filter((item) => !item.destructive), ...items.filter((item) => item.destructive)];

  return (
    <>
      <TooltipIconButton
        label={buttonLabel}
        size="small"
        disabled={disabled}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={sx}
      >
        <LuEllipsis size={16} />
      </TooltipIconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {ordered.map((item) => (
          <MenuItem
            key={item.key}
            disabled={item.disabled}
            onClick={() => {
              setAnchor(null);
              item.onClick();
            }}
            sx={item.destructive ? { color: "error.main" } : undefined}
          >
            {item.icon ? <ListItemIcon sx={{ color: "inherit" }}>{item.icon}</ListItemIcon> : null}
            <ListItemText>{item.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
