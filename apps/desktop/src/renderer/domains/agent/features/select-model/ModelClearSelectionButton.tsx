import { Box, Button } from "@mui/material";
import { MODEL_ROW_HEIGHT_PX } from "./modelPickerLayout";

function buildModelButtonSx(isSelected: boolean) {
  return {
    justifyContent: "flex-start",
    minHeight: MODEL_ROW_HEIGHT_PX,
    px: 1.5,
    py: 0.25,
    borderRadius: 0,
    fontSize: 12,
    lineHeight: 1.5,

    color: isSelected ? "primary.main" : "text.secondary",
    bgcolor: isSelected ? "action.selected" : "transparent",
    "&:hover": {
      bgcolor: "action.hover",
    },
  } as const;
}

type ModelClearSelectionButtonProps = {
  label: string;
  selected: boolean;
  onClick: () => void;
};

/** Leading "use the default" entry of the model list. */
export function ModelClearSelectionButton({ label, selected, onClick }: ModelClearSelectionButtonProps) {
  return (
    <Button fullWidth size="small" onClick={onClick} sx={buildModelButtonSx(selected)}>
      <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {label}
      </Box>
    </Button>
  );
}
