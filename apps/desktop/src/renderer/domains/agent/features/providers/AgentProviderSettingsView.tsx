import { Alert, Box, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { getProviderName } from "@renderer/domains/model";
import { useQueryScope } from "@renderer/domains/session";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { AddButton } from "@renderer/ui/common/AddButton";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import { type ProviderCredential, providerQueries } from "../../queries/providerQueries";
import { CustomEndpointsSection } from "./CustomEndpointsSection";
import { ProviderCredentialDialog } from "./ProviderCredentialDialog";
import { RemoveProviderDialog } from "./RemoveProviderDialog";

type CredentialTarget = Pick<ComponentProps<typeof ProviderCredentialDialog>, "mode" | "initialProviderId">;

function ProviderRow({
  entry,
  onEdit,
  onRemove,
}: {
  entry: ProviderCredential;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  // An environment credential is not stored, so it can be neither edited nor removed here.
  const isAmbient = entry.type === "ambient";
  const typeLabel =
    entry.type === "api_key"
      ? t("settings.providers.credentialType.apiKey")
      : entry.type === "oauth"
        ? t("settings.providers.credentialType.oauth")
        : t("settings.providers.credentialType.ambient");

  return (
    <SettingsControlRow
      title={
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
          <ProviderMark providerId={entry.provider} size={18} />
          <Box component="span">{getProviderName(entry.provider)}</Box>
        </Box>
      }
      control={
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <Typography variant="caption" color="textSecondary" sx={{ mr: 0.5 }}>
            {typeLabel}
          </Typography>
          {entry.type === "api_key" ? (
            <Tooltip title={t("settings.providers.actions.edit")}>
              <IconButton
                size="small"
                onClick={onEdit}
                aria-label={`${t("settings.providers.actions.edit")} ${getProviderName(entry.provider)}`}
              >
                <LuPencil size={14} />
              </IconButton>
            </Tooltip>
          ) : null}
          {!isAmbient ? (
            <Tooltip title={t("settings.providers.actions.remove")}>
              <IconButton
                size="small"
                onClick={onRemove}
                aria-label={`${t("settings.providers.actions.remove")} ${getProviderName(entry.provider)}`}
              >
                <LuTrash2 size={14} />
              </IconButton>
            </Tooltip>
          ) : null}
        </Stack>
      }
    />
  );
}

/** Renders providers the Yishan agent can use, with add/edit/remove of stored credentials. */
export function AgentProviderSettingsView() {
  const { t } = useTranslation();
  const [credentialTarget, setCredentialTarget] = useState<CredentialTarget | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ProviderCredential | null>(null);

  const { data: providers, isLoading, error } = useQuery(providerQueries.list(useQueryScope()));

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.providers.title")}
        description={t("settings.providers.description")}
        action={
          <AddButton
            label={t("settings.providers.actions.add")}
            disabled={isLoading}
            onClick={() => setCredentialTarget({ mode: "add" })}
          />
        }
      />
      <SettingsCard>
        {error ? (
          <Alert severity="error">
            {t("settings.providers.loadError")} {getErrorMessage(error)}
          </Alert>
        ) : providers && providers.length === 0 ? (
          <EmptyListText>{t("settings.providers.empty")}</EmptyListText>
        ) : (
          <SettingsRows>
            {(providers ?? [])
              .slice()
              .sort((left, right) => getProviderName(left.provider).localeCompare(getProviderName(right.provider)))
              .map((entry) => (
                <ProviderRow
                  key={entry.provider}
                  entry={entry}
                  onEdit={() => setCredentialTarget({ mode: "edit", initialProviderId: entry.provider })}
                  onRemove={() => setRemoveTarget(entry)}
                />
              ))}
          </SettingsRows>
        )}
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1 }}>
          {t("settings.providers.appliesToNewSessions")}
        </Typography>
      </SettingsCard>
      <CustomEndpointsSection />
      {credentialTarget ? (
        <ProviderCredentialDialog
          {...credentialTarget}
          onClose={() => setCredentialTarget(null)}
          onSaved={() => setCredentialTarget(null)}
        />
      ) : null}
      {removeTarget ? (
        <RemoveProviderDialog
          provider={removeTarget}
          onClose={() => setRemoveTarget(null)}
          onRemoved={() => setRemoveTarget(null)}
        />
      ) : null}
    </Box>
  );
}
