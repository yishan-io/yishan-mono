import { InputAdornment, type SxProps, TextField, type Theme } from "@mui/material";
import { SelectChevron } from "@renderer/ui/common/SelectChevron";
import type { MouseEvent } from "react";
import { ProviderMark } from "../ProviderMark";
import type { ModelPickerOption } from "./modelOptions";

type Props = {
  selected: ModelPickerOption | null;
  /** Shown when no listed model is selected. */
  label: string;
  /** Names the field for assistive technology. */
  ariaLabel: string;
  isOpen: boolean;
  disabled?: boolean;
  onOpen: (anchor: HTMLElement) => void;
  /** Styles the field like the form's other fields. */
  sx?: SxProps<Theme>;
};

/** The model menu's trigger shaped as an outlined form field, to sit among a form's other fields. */
export function ModelFieldTrigger({ selected, label, ariaLabel, isOpen, disabled, onOpen, sx }: Props) {
  const open = (event: MouseEvent<HTMLElement>) => {
    if (!disabled) onOpen(event.currentTarget);
  };

  return (
    <TextField
      fullWidth
      disabled={disabled}
      value={selected ? `${selected.providerName} / ${selected.name}` : label}
      onClick={open}
      onKeyDown={(event) => {
        if (disabled || (event.key !== "Enter" && event.key !== " " && event.key !== "ArrowDown")) return;
        event.preventDefault();
        onOpen(event.currentTarget);
      }}
      sx={[
        { "& .MuiInputBase-root, & .MuiInputBase-input": { cursor: disabled ? "default" : "pointer" } },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      slotProps={{
        htmlInput: {
          readOnly: true,
          role: "combobox",
          "aria-label": ariaLabel,
          "aria-haspopup": "dialog",
          "aria-expanded": isOpen,
        },
        input: {
          startAdornment: selected ? (
            <InputAdornment position="start">
              <ProviderMark providerId={selected.providerId} isCustom={selected.isCustomProvider} size={16} />
            </InputAdornment>
          ) : undefined,
          endAdornment: (
            <InputAdornment position="end" sx={{ color: "text.secondary" }}>
              <SelectChevron />
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
