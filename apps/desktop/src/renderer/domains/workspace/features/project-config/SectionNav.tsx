import { Box, List, ListItemButton, ListItemText } from "@mui/material";
import type { SectionId } from "./configSections";

type Props = {
  activeSection: SectionId;
  items: Array<{
    id: SectionId;
    label: string;
  }>;

  onSelect: (sectionId: SectionId) => void;
};

export function SectionNav({ activeSection, items, onSelect }: Props) {
  return (
    <Box
      sx={{
        width: 220,
        borderRight: 1,
        borderColor: "divider",
        flexShrink: 0,
        py: 1,
      }}
    >
      <List dense>
        {items.map((section) => (
          <ListItemButton
            key={section.id}
            selected={activeSection === section.id}
            onClick={() => onSelect(section.id)}
            sx={{ borderRadius: 1, mx: 0.5 }}
          >
            <ListItemText primary={section.label} slotProps={{ primary: { variant: "body2" } }} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );
}
