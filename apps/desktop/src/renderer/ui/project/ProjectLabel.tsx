import { Box, Typography, type TypographyProps } from "@mui/material";
import { ProjectIcon } from "./ProjectIcon";

type Props = {
  name: string;
  icon?: string | null;
  color?: string | null;
  /** The name's text color; the icon keeps the project's color. */
  textColor?: TypographyProps["color"];
  iconTestId?: string;
};

/** A project's icon followed by its name, on one line. */
export function ProjectLabel({ name, icon, color, textColor, iconTestId }: Props) {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <ProjectIcon icon={icon} color={color} testId={iconTestId} />
      <Typography variant="body2" component="span" color={textColor} noWrap>
        {name}
      </Typography>
    </Box>
  );
}
