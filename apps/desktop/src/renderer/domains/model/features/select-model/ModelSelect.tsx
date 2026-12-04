import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { useMemo } from "react";
import { useModels } from "../../hooks/useModels";
import type { ModelAgent } from "../../queries/modelQueries";
import { toModelOption } from "./modelOption";

type Props = {
  /** The agent that runs the chosen model. */
  agent: ModelAgent;
  /** The chosen model id; empty means none. */
  value: string;
  /** Names the empty choice. */
  emptyLabel: string;
  disabled?: boolean;
  fullWidth?: boolean;
  onChange: (modelId: string) => void;
};

/** Chooses an optional model from the available ones. A chosen model that is no longer listed stays visible. */
export function ModelSelect({ agent, value, emptyLabel, disabled, fullWidth, onChange }: Props) {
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
    />
  );
}
