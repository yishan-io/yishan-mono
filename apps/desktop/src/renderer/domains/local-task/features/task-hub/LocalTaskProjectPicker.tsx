import { Autocomplete, type AutocompleteRenderInputParams, Box, TextField } from "@mui/material";
import { VirtualizedListbox } from "@renderer/ui/common/VirtualizedListbox";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import type React from "react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LocalTaskProjectOption } from "./localTaskProjectOptions";

type LocalTaskProjectPickerProps = {
  options: LocalTaskProjectOption[];
  value: LocalTaskProjectOption | null;
  onChange: (project: LocalTaskProjectOption | null) => void;
  disabled: boolean;
};

const PROJECT_ICON_BADGE_SX = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 18,
  height: 18,
  borderRadius: 0.5,
  color: "common.white",
  fontSize: 10,
  fontWeight: 700,
  flexShrink: 0,
};

const PROJECT_OPTION_SX = { display: "flex", alignItems: "center", gap: 1 };

/** Autocomplete for choosing the project a new Local Task belongs to. */
export function LocalTaskProjectPicker({ options, value, onChange, disabled }: LocalTaskProjectPickerProps) {
  const { t } = useTranslation();
  const handleChange = useCallback(
    (_event: React.SyntheticEvent, nextProject: LocalTaskProjectOption | null) => onChange(nextProject),
    [onChange],
  );
  const renderProjectInput = useCallback(
    (params: AutocompleteRenderInputParams) => (
      <TextField
        {...params}
        size="small"
        placeholder={t("localTask.fields.project")}
        slotProps={{
          ...params.slotProps,
          htmlInput: { ...params.slotProps.htmlInput, "aria-label": t("localTask.fields.project") },
          input: {
            ...params.slotProps.input,
            startAdornment: value ? (
              <>
                <Box sx={{ ...PROJECT_ICON_BADGE_SX, bgcolor: value.color ?? "primary.main", ml: 0.5 }}>
                  {renderProjectIcon(value.icon ?? undefined, 10)}
                </Box>
                {params.slotProps.input.startAdornment}
              </>
            ) : (
              params.slotProps.input.startAdornment
            ),
          },
        }}
      />
    ),
    [value, t],
  );
  const renderProjectOption = useCallback(
    (optionProps: React.HTMLAttributes<HTMLLIElement>, option: LocalTaskProjectOption) => (
      <Box component="li" {...optionProps} sx={PROJECT_OPTION_SX}>
        <Box sx={{ ...PROJECT_ICON_BADGE_SX, bgcolor: option.color ?? "primary.main" }}>
          {renderProjectIcon(option.icon ?? undefined, 10)}
        </Box>
        {option.name}
      </Box>
    ),
    [],
  );

  return (
    <Autocomplete
      size="small"
      disabled={disabled}
      options={options}
      value={value}
      onChange={handleChange}
      getOptionLabel={(option) => option.name}
      renderInput={renderProjectInput}
      renderOption={renderProjectOption}
      slotProps={{ listbox: { component: VirtualizedListbox } }}
    />
  );
}
