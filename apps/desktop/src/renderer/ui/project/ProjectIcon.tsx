import { Avatar } from "@mui/material";
import { renderProjectIcon } from "./projectIcons";

type Props = {
  icon?: string | null;
  color?: string | null;
  size?: number;
  testId?: string;
};

/** A project's icon on its color. */
export function ProjectIcon({ icon, color, size = 16, testId }: Props) {
  return (
    <Avatar
      variant="rounded"
      data-testid={testId}
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        bgcolor: color || "primary.main",
        color: "common.white",
        fontSize: size * 0.625,
        fontWeight: 700,
      }}
    >
      {renderProjectIcon(icon ?? undefined, Math.round(size * 0.6))}
    </Avatar>
  );
}
