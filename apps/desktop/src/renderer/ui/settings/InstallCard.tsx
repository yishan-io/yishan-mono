import { Alert, Box, Button, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { ReactNode } from "react";
import { LuTerminal } from "react-icons/lu";
import { CenteredSpinner } from "../common/CenteredSpinner";
import { SettingsCard } from "./SettingsCard";
import { SettingsControlRow } from "./SettingsControlRow";
import { SettingsRows } from "./SettingsRows";

type Props = {
  title: string;
  description: string;
  isLoading: boolean;
  error: string | null;
  isInstalled: boolean;
  /** Version or path when installed. */
  status: string;
  /** The install, update or uninstall button. */
  action: ReactNode;
};

/** A command line tool: what it is, whether it is installed, and the action to change that. */
export function InstallCard({ title, description, isLoading, error, isInstalled, status, action }: Props) {
  return (
    <SettingsCard>
      {isLoading ? (
        <CenteredSpinner />
      ) : (
        <>
          {error ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          ) : null}
          <SettingsRows>
            <SettingsControlRow
              title={
                <Typography
                  variant="body2"
                  component="div"
                  sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}
                >
                  <LuTerminal size={16} />
                  <Box component="span">{title}</Box>
                </Typography>
              }
              description={description}
              control={<Box component="span" />}
            />
            <SettingsControlRow
              title={
                <Typography variant="body2" sx={isInstalled ? { fontFamily: MONO_FONT_FAMILY } : undefined}>
                  {status}
                </Typography>
              }
              control={action}
            />
          </SettingsRows>
        </>
      )}
    </SettingsCard>
  );
}

type ButtonProps = {
  children: ReactNode;
  busy: boolean;
  disabled?: boolean;
  color?: "primary" | "inherit";
  onClick: () => void;
};

/** The action button of an install card; shows progress while busy. */
export function InstallButton({ children, busy, disabled = false, color = "primary", onClick }: ButtonProps) {
  return (
    <Button
      size="small"
      variant="text"
      color={color}
      disabled={disabled}
      loading={busy}
      loadingPosition="start"
      startIcon={busy ? <Box component="span" /> : undefined}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
