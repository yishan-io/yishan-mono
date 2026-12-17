import { Box } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { ReactNode } from "react";

const thSx = {
  px: 1.5,
  py: 0.75,
  textAlign: "left" as const,
  typography: "overline",
  color: "text.secondary",
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
} as const;

const tdSx = {
  px: 1.5,
  py: 1,
  fontSize: 12,
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
};

const tdMonoSx = { ...tdSx, fontFamily: MONO_FONT_FAMILY };

const tdNumericSx = { ...tdMonoSx, textAlign: "right" as const };

const thNumericSx = { ...thSx, textAlign: "right" as const };

type Column<Row> = {
  label: string;
  /** Right-aligned monospace figures. */
  numeric?: boolean;
  mono?: boolean;
  render: (row: Row) => ReactNode;
};

type Props<Row> = {
  columns: Column<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
};

/** Table of usage figures: open rows under a small-capitals header, parted by thin rules. */
export function InsightsTable<Row>({ columns, rows, getRowId }: Props<Row>) {
  return (
    <Box
      component="table"
      sx={{
        width: "100%",
        borderCollapse: "collapse",
        tableLayout: "auto",
        // Open rows, no frame: the first and last columns line up with the heading above.
        "& th:first-of-type, & td:first-of-type": { pl: 0 },
        "& th:last-of-type, & td:last-of-type": { pr: 0 },
        "& tbody tr:last-of-type td": { borderBottom: 0 },
      }}
    >
      <Box component="thead">
        <Box component="tr">
          {columns.map((column) => (
            <Box component="th" key={column.label} sx={column.numeric ? thNumericSx : thSx}>
              {column.label}
            </Box>
          ))}
        </Box>
      </Box>
      <Box component="tbody">
        {rows.map((row) => (
          <Box component="tr" key={getRowId(row)}>
            {columns.map((column) => (
              <Box component="td" key={column.label} sx={column.numeric ? tdNumericSx : column.mono ? tdMonoSx : tdSx}>
                {column.render(row)}
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
