import { Autocomplete, type AutocompleteRenderInputParams, Box, TextField } from "@mui/material";
import { VirtualizedListbox } from "@renderer/ui/common/VirtualizedListbox";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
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
                <Box sx={{ display: "inline-flex", ml: 0.5 }}>
                  <ProjectIcon icon={value.icon} color={value.color} />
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
        <ProjectIcon icon={option.icon} color={option.color} />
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
