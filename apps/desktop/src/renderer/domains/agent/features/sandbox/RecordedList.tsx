import { Box, Button } from "@mui/material";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useMutation } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  title: string;
  description: string;
  emptyText: string;
  /** The rows; undefined while they load. */
  rows: ReactNode[] | undefined;
  error: Error | null;
  onRetry: () => void;
  onClear: () => Promise<void>;
};

/** What agents did outside the limits, with a way to forget it. */
export function RecordedList({ title, description, emptyText, rows, error, onRetry, onClear }: Props) {
  const { t } = useTranslation();
  const clear = useMutation({ mutationFn: onClear }, rendererQueryClient);
  return (
    <Box>
      <SettingsSectionHeader
        level="subsection"
        title={title}
        description={description}
        action={
          rows?.length ? (
            <Button size="small" disabled={clear.isPending} onClick={() => clear.mutate()}>
              {t("settings.sandbox.writes.clear")}
            </Button>
          ) : undefined
        }
      />
      {error ? <ErrorRetryAlert message={error.message} onRetry={onRetry} /> : null}
      {rows ? (
        <SettingsCard>
          {rows.length === 0 ? <EmptyListText>{emptyText}</EmptyListText> : <SettingsRows>{rows}</SettingsRows>}
        </SettingsCard>
      ) : null}
    </Box>
  );
}
