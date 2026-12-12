import { Box, Chip, Typography } from "@mui/material";
import { FieldRow } from "./FieldRow";

type Props = {
  label: string;
  values: string[];
  /** Shown without any value. */
  emptyLabel: string;
};

/** A field whose values show as chips. */
export function ChipsRow({ label, values, emptyLabel }: Props) {
  return (
    <FieldRow label={label}>
      {values.length > 0 ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
          {values.map((value) => (
            <Chip key={value} size="small" variant="outlined" label={value} />
          ))}
        </Box>
      ) : (
        <Typography variant="body2">{emptyLabel}</Typography>
      )}
    </FieldRow>
  );
}
