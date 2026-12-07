import { Box, List, ListItemButton, ListItemIcon, ListItemText, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { SIDEBAR_ICON_SIZE, SIDEBAR_ITEM_HEIGHT } from "./sidebarItem";

export type SideNavItem = {
  id: string;
  label: ReactNode;
  /** A react-icons glyph, drawn at the sidebar's icon size. */
  icon?: React.ComponentType<{ size?: number }>;
  /** A second, smaller line under the label, such as where a search result lives. */
  secondary?: ReactNode;
  selected?: boolean;
};

type Props = {
  items: readonly SideNavItem[];
  onSelect: (id: string) => void;
  /** A small-capitals group title above the items. */
  title?: ReactNode;
};

/**
 * One group of a page's or dialog's section navigation: rows as tall and round as the main sidebar's, with the
 * theme's selected background. Stack several for grouped sections.
 */
export function SideNav({ items, onSelect, title }: Props) {
  return (
    <Box>
      {title ? (
        <Typography variant="overline" component="div" sx={{ color: "text.secondary", px: 1, mb: 0.5 }}>
          {title}
        </Typography>
      ) : null}
      <List disablePadding>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <ListItemButton
              key={item.id}
              selected={item.selected}
              onClick={() => onSelect(item.id)}
              sx={{ borderRadius: 1, minHeight: SIDEBAR_ITEM_HEIGHT, px: 1 }}
            >
              {Icon ? (
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <Icon size={SIDEBAR_ICON_SIZE} />
                </ListItemIcon>
              ) : null}
              <ListItemText
                primary={item.label}
                secondary={item.secondary}
                slotProps={{
                  primary: { variant: "body2" },
                  secondary: { variant: "caption", color: "textSecondary" },
                }}
              />
            </ListItemButton>
          );
        })}
      </List>
    </Box>
  );
}
