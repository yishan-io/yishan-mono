import { Alert, Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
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
                <EmptyListText>{emptyLabel}</EmptyListText>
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
  /** An icon right after the name, such as where the item comes from. */
  mark?: ReactNode;
  /** What the item is (scope, transport, access), shown after the name as one line of secondary text. */
  meta?: (string | false | null | undefined)[];
  /** The item's one state worth a look, a `StatusBadge`. */
  status?: ReactNode;
  /** Secondary lines below the name; empty ones are left out. */
  details?: (string | null | undefined)[];
};

/** Table cell naming one item: name, mark, what it is, its state, then its details below. */
export function SettingsItemCell({ name, mark, meta = [], status, details = [] }: ItemProps) {
  const metaText = meta.filter(Boolean).join(" · ");
  return (
    <TableCell>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 1, rowGap: 0.5 }}>
        <Box component="span" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
          {name}
        </Box>
        {mark}
        {metaText ? (
          <Typography variant="caption" color="textSecondary">
            {metaText}
          </Typography>
        ) : null}
        {status}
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
