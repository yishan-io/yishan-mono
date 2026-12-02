import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

export type SettingsErrorBoundaryProps = {
  /** Section label shown in the fallback UI so the user knows which panel failed. */
  sectionLabel: string;
  children: ReactNode;
};

type SettingsErrorBoundaryState = {
  error: Error | null;
};

type FallbackProps = { sectionLabel: string; message: string; onRetry: () => void };

function ErrorFallback({ sectionLabel, message, onRetry }: FallbackProps) {
  const { t } = useTranslation();

  return (
    <Box sx={{ p: 2 }}>
      <Alert severity="error" sx={{ mb: 1 }}>
        <Stack spacing={0.5}>
          <Typography variant="body2">{t("settings.renderError", { section: sectionLabel })}</Typography>
          <Typography variant="caption" color="textSecondary">
            {message}
          </Typography>
        </Stack>
      </Alert>
      <Button size="small" variant="outlined" onClick={onRetry}>
        {t("common.actions.retry")}
      </Button>
    </Box>
  );
}

/**
 * Catches render-time exceptions inside one settings panel and shows a recoverable
 * fallback instead of blanking the entire view.
 */
export class SettingsErrorBoundary extends Component<SettingsErrorBoundaryProps, SettingsErrorBoundaryState> {
  override state: SettingsErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): SettingsErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[SettingsErrorBoundary] ${this.props.sectionLabel} render error`, error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ error: null });
  };

  override render() {
    if (this.state.error) {
      return (
        <ErrorFallback
          sectionLabel={this.props.sectionLabel}
          message={this.state.error.message}
          onRetry={this.handleRetry}
        />
      );
    }

    return this.props.children;
  }
}
