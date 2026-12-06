import type { SxProps, Theme } from "@mui/material";
import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { useMemo } from "react";
import { useModels } from "../../hooks/useModels";
import type { ModelAgent } from "../../queries/modelQueries";
import { toModelOption } from "./modelOption";

type Props = {
  /** The chosen model id; empty means none. */
  value: string;
  /** Names the empty choice. */
  emptyLabel: string;
  disabled?: boolean;
  fullWidth?: boolean;
  onChange: (modelId: string) => void;
  /** Whose models to offer; the Yishan agent's by default. */
  agent?: ModelAgent;
  /** Shapes it as an outlined form field named `label`, styled by `sx`, instead of a compact text button. */
  field?: { label: string; sx?: SxProps<Theme> };
};

/** Chooses an optional model from the available ones. A chosen model that is no longer listed stays visible. */
export function ModelSelect({ value, emptyLabel, disabled, fullWidth, onChange, agent, field }: Props) {
  const { models, isLoading } = useModels(agent);
  const options = useMemo(() => {
    const isListed = !value || models.some((model) => model.id === value);
    return (isListed ? models : [{ id: value, name: value }, ...models]).map(toModelOption);
  }, [models, value]);
  const selected = options.find((option) => option.id === value) ?? null;

  return (
    <ModelMenuButton
      options={options}
      selected={selected}
      label={selected ? `${selected.providerName}/${selected.name}` : emptyLabel}
      disabled={disabled || isLoading}
      fullWidth={fullWidth}
      onSelect={(option) => onChange(option.id)}
      clear={{ label: emptyLabel, onClear: () => onChange("") }}
      variant={field ? "field" : "text"}
      fieldLabel={field?.label}
      fieldSx={field?.sx}
    />
  );
}
