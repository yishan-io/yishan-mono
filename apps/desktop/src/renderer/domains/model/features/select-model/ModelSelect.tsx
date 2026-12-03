import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { useMemo } from "react";
import { useModels } from "../../hooks/useModels";
import { buildModelPickerOption, stripProviderPrefix } from "../../modelPicker";

type Props = {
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

/** Chooses an optional model from the available ones. A chosen model that is no longer listed stays visible. */
export function ModelSelect({ value, emptyLabel, disabled, fullWidth, onChange }: Props) {
  const { models, isLoading } = useModels();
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
      disabled={disabled || isLoading}
      fullWidth={fullWidth}
      onSelect={(option) => onChange(option.id)}
      clear={{ label: emptyLabel, onClear: () => onChange("") }}
    />
  );
}
