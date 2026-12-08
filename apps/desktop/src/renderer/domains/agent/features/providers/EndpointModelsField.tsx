import { Box, Button, Checkbox, FormControlLabel, Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { useTranslation } from "react-i18next";
import { LuDownload, LuPlus, LuTrash2 } from "react-icons/lu";
import type { EndpointModelRow } from "./endpointForm";

const KEY = "settings.providers.endpoints.dialog";
const ROW_SX = { display: "flex", alignItems: "center", gap: 1 } as const;
const CONTEXT_SX = { width: 128, flexShrink: 0 } as const;
const CHECK_SX = { mr: 0, flexShrink: 0 } as const;
const EMPTY_ROW: EndpointModelRow = { id: "", contextWindow: "", isReasoning: false, hasImages: false };

type Props = {
  rows: EndpointModelRow[];
  isFetching: boolean;
  canFetch: boolean;
  error?: string | null;
  onChange: (rows: EndpointModelRow[]) => void;
  onFetch: () => void;
};

/** Edits the models a custom endpoint serves: typed by hand, or fetched from the endpoint's models API. */
export function EndpointModelsField({ rows, isFetching, canFetch, error, onChange, onFetch }: Props) {
  const { t } = useTranslation();
  const update = (index: number, patch: Partial<EndpointModelRow>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <FormField label={t(`${KEY}.modelsLabel`)} help={t(`${KEY}.modelsHelp`)} error={error}>
      <Stack spacing={1}>
        {rows.map((row, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity while their id is being typed
          <Box key={index} sx={ROW_SX}>
            <TextField
              fullWidth
              placeholder="gpt-4o"
              value={row.id}
              onChange={(event) => update(index, { id: event.target.value })}
              slotProps={{ htmlInput: { "aria-label": t(`${KEY}.modelId`), spellCheck: false } }}
            />
            <TextField
              sx={CONTEXT_SX}
              placeholder="128000"
              value={row.contextWindow}
              onChange={(event) => update(index, { contextWindow: event.target.value })}
              slotProps={{ htmlInput: { "aria-label": t(`${KEY}.contextWindow`), inputMode: "numeric" } }}
            />
            <FormControlLabel
              sx={CHECK_SX}
              label={t(`${KEY}.reasoning`)}
              control={
                <Checkbox
                  size="small"
                  checked={row.isReasoning}
                  onChange={(event) => update(index, { isReasoning: event.target.checked })}
                />
              }
            />
            <FormControlLabel
              sx={CHECK_SX}
              label={t(`${KEY}.images`)}
              control={
                <Checkbox
                  size="small"
                  checked={row.hasImages}
                  onChange={(event) => update(index, { hasImages: event.target.checked })}
                />
              }
            />
            <TooltipIconButton
              size="small"
              label={t(`${KEY}.removeModel`)}
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              <LuTrash2 size={14} />
            </TooltipIconButton>
          </Box>
        ))}
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button size="small" startIcon={<LuPlus />} onClick={() => onChange([...rows, EMPTY_ROW])}>
            {t(`${KEY}.addModel`)}
          </Button>
          <Button
            size="small"
            startIcon={<LuDownload />}
            loading={isFetching}
            loadingPosition="start"
            disabled={!canFetch}
            onClick={onFetch}
          >
            {t(`${KEY}.fetchModels`)}
          </Button>
        </Box>
      </Stack>
    </FormField>
  );
}
