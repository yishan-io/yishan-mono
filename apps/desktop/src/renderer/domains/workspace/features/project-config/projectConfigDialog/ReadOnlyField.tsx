import { Box, Stack, Typography } from "@mui/material";

type Props = {
  label: string;
  value: string;
};

/** Labelled value that the dialog shows but cannot change. */
export function ReadOnlyField({ label, value }: Props) {
  return (
    <Box>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
        {label}
      </Typography>
      <Stack
        direction="row"
        sx={{ alignItems: "center", minHeight: 40, px: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }}
      >
        <Typography variant="body2" sx={{ color: value ? "text.primary" : "text.disabled" }}>
          {value || "-"}
        </Typography>
      </Stack>
    </Box>
  );
}
