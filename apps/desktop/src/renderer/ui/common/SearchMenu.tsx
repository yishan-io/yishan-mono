import { Box, Menu, MenuItem, TextField, Typography } from "@mui/material";
import { type ReactNode, useState } from "react";

export type SearchMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  iconColor?: string;
  /** What the search matches; the label when left out. */
  searchText?: string;
  selected?: boolean;
  onSelect: () => void;
};

type Props = {
  /** The menu is open while it has an anchor. */
  anchorEl: HTMLElement | null;
  placeholder: string;
  items: SearchMenuItem[];
  onClose: () => void;
};

/** A menu of items that narrows as the user types. */
export function SearchMenu({ anchorEl, placeholder, items, onClose }: Props) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <Menu open={Boolean(anchorEl)} anchorEl={anchorEl} onClose={close}>
      <MenuItem disableGutters sx={{ px: 1, py: 0.5, cursor: "default" }}>
        <TextField
          autoFocus
          fullWidth
          placeholder={placeholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          slotProps={{ htmlInput: { "aria-label": placeholder } }}
          sx={{
            "& .MuiInputBase-root": { minHeight: 28 },
            "& .MuiInputBase-input": { py: 0.5, fontSize: 13 },
          }}
        />
      </MenuItem>
      {items
        .filter((item) => (item.searchText ?? item.label).toLowerCase().includes(normalizedQuery))
        .map((item) => (
          <MenuItem
            key={item.id}
            selected={item.selected}
            onClick={() => {
              close();
              item.onSelect();
            }}
          >
            <Box component="span" sx={{ display: "inline-flex", alignItems: "center", mr: 1, color: item.iconColor }}>
              {item.icon}
            </Box>
            <Typography variant="body2" noWrap>
              {item.label}
            </Typography>
          </MenuItem>
        ))}
    </Menu>
  );
}
