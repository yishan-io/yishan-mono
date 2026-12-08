import { MenuItem, TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import type { AgentEndpoint } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { saveEndpoint } from "../../mutations/endpointMutations";
import { fetchEndpointModels } from "../../queries/endpointQueries";
import { EndpointModelsField } from "./EndpointModelsField";
import {
  ENDPOINT_APIS,
  type EndpointForm,
  buildEndpointInput,
  createEndpointForm,
  isEndpointApi,
  isHttpUrl,
  mergeDiscoveredModels,
  parseHeaders,
} from "./endpointForm";

const KEY = "settings.providers.endpoints";
const MONO_INPUT_SX = { fontFamily: "monospace", fontSize: "0.8rem" };

type Props = {
  /** The endpoint to edit; none adds one. */
  endpoint?: AgentEndpoint;
  onClose: () => void;
};

/** Adds or edits a custom model endpoint (LiteLLM, a company gateway) of the Yishan agent. */
export function EndpointDialog({ endpoint, onClose }: Props) {
  const { t } = useTranslation();
  const [form, setForm] = useState<EndpointForm>(() => createEndpointForm(endpoint));
  const change = (patch: Partial<EndpointForm>) => setForm((current) => ({ ...current, ...patch }));

  const save = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const built = buildEndpointInput(form, endpoint?.id);
      if ("error" in built) throw new Error(t(`${KEY}.errors.${built.error}`));
      await saveEndpoint(built.input, form.apiKey.trim());
    },
    onSuccess: onClose,
  });
  const discover = useMutation({
    networkMode: "always",
    mutationFn: () =>
      fetchEndpointModels({
        ...(endpoint ? { id: endpoint.id } : {}),
        baseUrl: form.baseUrl.trim(),
        api: form.api,
        ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
        headers: parseHeaders(form.headersText) ?? {},
      }),
    onSuccess: (models) =>
      setForm((current) => ({ ...current, models: mergeDiscoveredModels(current.models, models) })),
  });

  const isAnthropic = form.api === "anthropic-messages";
  const hasHeaderError = parseHeaders(form.headersText) === null;
  const keyHelp = endpoint?.hasKey ? t(`${KEY}.dialog.keyKeepHelp`) : t(`${KEY}.dialog.keyHelp`);

  return (
    <FormDialog
      open
      title={t(`${KEY}.dialog.${endpoint ? "editTitle" : "addTitle"}`)}
      error={save.error ? getErrorMessage(save.error) : null}
      submitLabel={t("settings.providers.actions.save")}
      cancelLabel={t("settings.providers.actions.cancel")}
      busy={save.isPending}
      maxWidth="md"
      onSubmit={() => save.mutate()}
      onClose={() => {
        if (!save.isPending) onClose();
      }}
    >
      <FormField
        label={t(`${KEY}.dialog.nameLabel`)}
        help={endpoint ? `ID: ${endpoint.id}` : t(`${KEY}.dialog.nameHelp`)}
      >
        {({ id }) => (
          <TextField
            id={id}
            autoFocus={!endpoint}
            fullWidth
            placeholder="Acme LiteLLM"
            value={form.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </FormField>
      <FormField label={t(`${KEY}.dialog.apiLabel`)}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            value={form.api}
            onChange={(event) => {
              if (isEndpointApi(event.target.value)) change({ api: event.target.value });
            }}
            slotProps={{ select: { labelId } }}
          >
            {ENDPOINT_APIS.map((api) => (
              <MenuItem key={api} value={api}>
                {t(`${KEY}.api.${api}`)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
      <FormField
        label={t(`${KEY}.dialog.baseUrlLabel`)}
        help={t(`${KEY}.dialog.${isAnthropic ? "baseUrlHelpAnthropic" : "baseUrlHelp"}`)}
        error={form.baseUrl.trim() && !isHttpUrl(form.baseUrl) ? t(`${KEY}.errors.baseUrlInvalid`) : null}
      >
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            placeholder={isAnthropic ? "https://llm.example.com" : "https://llm.example.com/v1"}
            value={form.baseUrl}
            onChange={(event) => change({ baseUrl: event.target.value })}
            slotProps={{ htmlInput: { spellCheck: false } }}
          />
        )}
      </FormField>
      <FormField label={t(`${KEY}.dialog.keyLabel`)} help={keyHelp}>
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            type="password"
            placeholder={endpoint?.hasKey ? "••••••••" : "sk-…"}
            value={form.apiKey}
            onChange={(event) => change({ apiKey: event.target.value })}
          />
        )}
      </FormField>
      <FormField
        label={t(`${KEY}.dialog.headersLabel`)}
        help={t(`${KEY}.dialog.headersHelp`)}
        error={hasHeaderError ? t(`${KEY}.errors.headerInvalid`) : null}
      >
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            multiline
            minRows={2}
            placeholder="X-Team: platform"
            value={form.headersText}
            onChange={(event) => change({ headersText: event.target.value })}
            slotProps={{ htmlInput: { spellCheck: false }, input: { sx: MONO_INPUT_SX } }}
          />
        )}
      </FormField>
      <EndpointModelsField
        rows={form.models}
        isFetching={discover.isPending}
        canFetch={isHttpUrl(form.baseUrl) && !hasHeaderError}
        error={discover.error ? getErrorMessage(discover.error) : null}
        onChange={(models) => change({ models })}
        onFetch={() => discover.mutate()}
      />
    </FormDialog>
  );
}
