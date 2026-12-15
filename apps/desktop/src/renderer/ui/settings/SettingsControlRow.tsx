import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type SettingsRowLabelProps = {
  title: ReactNode;
  description?: ReactNode;
};

/**
 * Renders one standardized settings row label with optional secondary description text.
 */
function SettingsRowLabel({ title, description }: SettingsRowLabelProps) {
  return (
    <Box sx={{ flex: 1, pr: 2, minWidth: 0 }}>
      <Typography variant="body2" component="div" noWrap>
        {title}
      </Typography>
      {description ? (
        <Typography
          variant="caption"
          noWrap
          sx={{
            color: "text.secondary",
            display: "block",
          }}
        >
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}

type SettingsControlRowProps = {
  title: ReactNode;
  description?: ReactNode;
  control: ReactNode;
};

/**
 * Provides one shared left-label/right-control row shell for settings inputs.
 */
export function SettingsControlRow({ title, description, control }: SettingsControlRowProps) {
  return (
    <Box
      sx={{
        width: "100%",
        minHeight: 56,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <SettingsRowLabel title={title} description={description} />
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", pl: 1, flexShrink: 0 }}>
        {control}
      </Box>
    </Box>
  );
}
