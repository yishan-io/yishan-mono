import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { useMemo } from "react";
import { buildModelPickerOption, stripProviderPrefix } from "../../providers/modelPicker";

type Props = {
  models: { id: string; name: string }[];
  /** The chosen model id; empty means none. */
  value: string;
  /** Names the empty choice. */
  emptyLabel: string;
  disabled?: boolean;
  fullWidth?: boolean;
  onChange: (modelId: string) => void;
};

function toOption({ id, name }: { id: string; name: string }) {
  const option = buildModelPickerOption({ id, name });
  return { ...option, name: stripProviderPrefix(option.name, option.providerId, option.providerName) };
}

/** Chooses an optional model. A chosen model that is no longer listed stays visible. */
export function ModelSelect({ models, value, emptyLabel, disabled, fullWidth, onChange }: Props) {
  const options = useMemo(() => {
    const isListed = !value || models.some((model) => model.id === value);
    return (isListed ? models : [{ id: value, name: value }, ...models]).map(toOption);
  }, [models, value]);
  const selected = options.find((option) => option.id === value) ?? null;

  return (
    <ModelMenuButton
      options={options}
      selected={selected}
      label={selected ? `${selected.providerName}/${selected.name}` : emptyLabel}
      disabled={disabled}
      fullWidth={fullWidth}
      onSelect={(option) => onChange(option.id)}
      clear={{ label: emptyLabel, onClear: () => onChange("") }}
    />
  );
}
