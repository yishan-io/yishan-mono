import { Box, Typography } from "@mui/material";

const thSx = {
  px: 1.5,
  py: 0.75,
  textAlign: "left" as const,
  fontWeight: 600,
  fontSize: 11,
  textTransform: "uppercase" as const,
  letterSpacing: "0.06em",
  color: "text.secondary",
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
  bgcolor: "background.paper",
} as const;

const tdSx = {
  px: 1.5,
  py: 1,
  fontSize: 12,
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
};

const tdNumericSx = { ...tdSx, textAlign: "right" as const, fontFamily: "monospace" };

const thNumericSx = { ...thSx, textAlign: "right" as const };

export type WorkspaceInsightsTableRow = {
  id: string;
  projectName: string;
  branch: string | null;
  numericValues: string[];
};

type WorkspaceInsightsTableProps = {
  projectLabel: string;
  branchLabel: string;
  numericLabels: string[];
  rows: WorkspaceInsightsTableRow[];
};

/**
 * Renders project and branch columns followed by right-aligned numeric columns for workspace rows.
 */
export function WorkspaceInsightsTable({
  projectLabel,
  branchLabel,
  numericLabels,
  rows,
}: WorkspaceInsightsTableProps) {
  return (
    <Box
      component="table"
      sx={{
        width: "100%",
        borderCollapse: "collapse",
        tableLayout: "auto",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        overflow: "hidden",
      }}
    >
      <Box component="thead">
        <Box component="tr">
          <Box component="th" sx={thSx}>
            {projectLabel}
          </Box>
          <Box component="th" sx={thSx}>
            {branchLabel}
          </Box>
          {numericLabels.map((label) => (
            <Box component="th" key={label} sx={thNumericSx}>
              {label}
            </Box>
          ))}
        </Box>
      </Box>
      <Box component="tbody">
        {rows.map((row) => (
          <Box component="tr" key={row.id}>
            <Box component="td" sx={tdSx}>
              <Typography variant="body2" sx={{ fontSize: 12 }}>
                {row.projectName}
              </Typography>
            </Box>
            <Box component="td" sx={{ ...tdSx, fontFamily: "monospace" }}>
              {row.branch || "-"}
            </Box>
            {row.numericValues.map((value, index) => (
              <Box component="td" key={numericLabels[index]} sx={tdNumericSx}>
                {value}
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
