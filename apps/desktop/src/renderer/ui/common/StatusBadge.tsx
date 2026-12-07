import { Chip } from "@mui/material";

export type StatusTone = "success" | "warning" | "error" | "neutral";

type Props = {
  label: string;
  tone: StatusTone;
  "data-testid"?: string;
};

/**
 * A thing's state, when it is worth a look: invalid, disabled, needs approval, connected. One per row at most, in a
 * tone that says how much it matters. What a thing is (its scope, transport, type) is not a state: write it as
 * secondary text instead.
 */
export function StatusBadge({ label, tone, "data-testid": testId }: Props) {
  return (
    <Chip
      size="small"
      variant="outlined"
      color={tone === "neutral" ? "default" : tone}
      label={label}
      data-testid={testId}
      sx={{ height: 20, flexShrink: 0, typography: "caption", "& .MuiChip-label": { px: 0.75 } }}
    />
  );
}
