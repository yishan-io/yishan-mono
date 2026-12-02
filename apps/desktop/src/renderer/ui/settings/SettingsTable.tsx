import { Alert, Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { CenteredSpinner } from "../common/CenteredSpinner";

type Props = {
  /** Column headings; the actions column has an empty one. */
  columns: string[];
  isLoading: boolean;
  error: string | null;
  isEmpty: boolean;
  emptyLabel: string;
  children: ReactNode;
};

const TABLE_SX = {
  "& th": { fontWeight: 600 },
  "& th, & td": { borderBottomColor: "divider" },
  "& tbody tr:last-of-type td": { borderBottom: "none" },
  "& .MuiTableCell-body": { py: 1.25 },
};

/** A table of installed or configured items with loading, error and empty states. Children are its rows. */
export function SettingsTable({ columns, isLoading, error, isEmpty, emptyLabel, children }: Props) {
  if (isLoading) return <CenteredSpinner />;

  return (
    <>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}
      <Table size="small" sx={TABLE_SX}>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell key={column}>{column}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {isEmpty && !error ? (
            <TableRow>
              <TableCell colSpan={columns.length}>
                <Typography variant="body2" sx={{ color: "text.secondary", py: 1 }}>
                  {emptyLabel}
                </Typography>
              </TableCell>
            </TableRow>
          ) : (
            children
          )}
        </TableBody>
      </Table>
    </>
  );
}

type ItemProps = {
  name: string;
  /** Icons or chips after the name. */
  badges?: ReactNode;
  /** Secondary lines below the name; empty ones are left out. */
  details?: (string | null | undefined)[];
};

/** Table cell naming one item. */
export function SettingsItemCell({ name, badges, details = [] }: ItemProps) {
  return (
    <TableCell>
      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
        <Box component="span" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
          {name}
        </Box>
        {badges}
      </Box>
      {details.filter(Boolean).map((detail) => (
        <Typography
          key={detail}
          variant="caption"
          sx={{ color: "text.secondary", display: "block", wordBreak: "break-word" }}
        >
          {detail}
        </Typography>
      ))}
    </TableCell>
  );
}

/** Right-aligned table cell holding a row's buttons. */
export function SettingsActionsCell({ children }: { children: ReactNode }) {
  return (
    <TableCell align="right">
      <Box sx={{ display: "inline-flex", gap: 0.5 }}>{children}</Box>
    </TableCell>
  );
}
