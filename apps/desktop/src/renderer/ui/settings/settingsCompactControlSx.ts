/** Compact size shared by the settings select and text field. */
export const SETTINGS_COMPACT_CONTROL_SX = {
  maxWidth: "100%",
  "& .MuiSelect-select.MuiSelect-select": {
    display: "flex",
    alignItems: "center",
    fontSize: "0.82rem",
    lineHeight: 1.25,
    minHeight: "unset",
    py: 0.875,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  "& .MuiInputBase-input": {
    fontSize: "0.82rem",
    lineHeight: 1.25,
    py: 0.875,
  },
} as const;
