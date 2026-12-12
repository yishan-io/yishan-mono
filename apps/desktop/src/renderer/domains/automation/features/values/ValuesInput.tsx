import { Autocomplete, TextField } from "@mui/material";
import { useState } from "react";

type Props = {
  id: string;
  value: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  /** Values to pick from; any other text can be typed. */
  options?: string[];
  /** Shown while there is no value. */
  placeholder?: string;
  maxLength?: number;
};

/** A list of short texts as chips: typed, or picked from `options`. */
export function ValuesInput({ id, value, onChange, disabled, options = [], placeholder, maxLength }: Props) {
  const [typed, setTyped] = useState("");
  const change = (values: string[]) => onChange([...new Set(values.map((item) => item.trim()).filter(Boolean))]);

  return (
    <Autocomplete
      id={id}
      multiple
      freeSolo
      filterSelectedOptions
      disabled={disabled}
      options={options}
      value={value}
      inputValue={typed}
      onInputChange={(_event, text) => setTyped(text)}
      onChange={(_event, values) => change(values)}
      // Text left in the field is a value too: dropping it would change what the list lets through.
      onBlur={() => {
        if (typed.trim()) change([...value, typed]);
        setTyped("");
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={value.length === 0 ? placeholder : undefined}
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps.htmlInput, maxLength },
          }}
        />
      )}
    />
  );
}
