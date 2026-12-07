import { Autocomplete, type AutocompleteRenderInputParams, Box, TextField } from "@mui/material";
import type React from "react";
import { useCallback, useMemo } from "react";
import { VirtualizedListbox } from "../common/VirtualizedListbox";
import { ProjectIcon } from "./ProjectIcon";
import { ProjectLabel } from "./ProjectLabel";

/** A project the field offers: a real project, or anything drawn like one (a local folder). */
export type ProjectFieldOption = {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
};

type Props = {
  /** The input's id, from `FormField`, so the field's label names it. */
  id?: string;
  options: readonly ProjectFieldOption[];
  /** The chosen project's id; null or an unknown id shows an empty field. */
  value: string | null;
  onChange: (projectId: string | null) => void;
  disabled?: boolean;
  /** Lets the field be emptied; off, a project stays chosen once picked. */
  clearable?: boolean;
};

/** Picks one project from a searchable list, each shown with its icon. Wrap it in `FormField`. */
export function ProjectField({ id, options, value, onChange, disabled, clearable = false }: Props) {
  const selected = useMemo(() => options.find((option) => option.id === value) ?? null, [options, value]);
  const handleChange = useCallback(
    (_event: React.SyntheticEvent, next: ProjectFieldOption | null) => onChange(next?.id ?? null),
    [onChange],
  );
  const renderInput = useCallback(
    (params: AutocompleteRenderInputParams) => (
      <TextField
        {...params}
        id={id ?? params.id}
        slotProps={{
          ...params.slotProps,
          input: {
            ...params.slotProps.input,
            startAdornment: selected ? (
              <>
                <Box sx={{ display: "inline-flex", ml: 0.5 }}>
                  <ProjectIcon icon={selected.icon} color={selected.color} />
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
    [id, selected],
  );
  const renderOption = useCallback(
    ({ key, ...optionProps }: React.HTMLAttributes<HTMLLIElement> & { key: React.Key }, option: ProjectFieldOption) => (
      <Box component="li" key={key} {...optionProps}>
        <ProjectLabel name={option.name} icon={option.icon} color={option.color} />
      </Box>
    ),
    [],
  );

  return (
    <Autocomplete<ProjectFieldOption, false, boolean>
      id={id}
      fullWidth
      disabled={disabled}
      disableClearable={!clearable}
      options={options}
      value={selected}
      onChange={handleChange}
      getOptionLabel={(option) => option.name}
      isOptionEqualToValue={(option, current) => option.id === current.id}
      renderInput={renderInput}
      renderOption={renderOption}
      slotProps={{ listbox: { component: VirtualizedListbox } }}
    />
  );
}
