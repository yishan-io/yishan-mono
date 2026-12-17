import { toModelOption } from "@renderer/domains/model";
import type { ModelPickerOption } from "@renderer/ui/agent/model-picker/modelOptions";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AgentModel } from "../../chat/types";
import type { DefaultModel } from "../../queries/defaultModelQueries";

type Input = {
  models: AgentModel[];
  currentModel: AgentModel | null;
  onModelChange: (model: AgentModel) => void;
  onSetDefaultModel?: (model: DefaultModel) => void;
};

/** What a model menu shows and does for chat models: its options, the selected one, its label, and the picks. */
export function useModelMenu({ models, currentModel, onModelChange, onSetDefaultModel }: Input) {
  const { t } = useTranslation();
  const modelOptions = useMemo(() => models.map(toModelOption), [models]);
  const selectedOption =
    modelOptions.find(
      (option) =>
        option.id === currentModel?.id &&
        (!currentModel.provider || option.providerId === currentModel.provider.trim().toLowerCase()),
    ) ?? null;
  // The listed option knows a custom endpoint's name; the session's model alone does not.
  const currentOption = selectedOption ?? (currentModel && toModelOption(currentModel));
  const modelLabel = currentOption
    ? `${currentOption.providerName}/${currentOption.name}`
    : t("agentChat.composer.selectModel");

  const selectModel = (option: ModelPickerOption) => {
    const model = models.find(
      (candidate) =>
        candidate.id === option.id &&
        (candidate.provider?.trim().toLowerCase() || option.providerId) === option.providerId,
    );
    if (model) onModelChange(model);
  };

  const setDefault = (option: ModelPickerOption) => {
    const model = models.find(
      (candidate) => candidate.id === option.id && candidate.provider?.trim().toLowerCase() === option.providerId,
    );
    if (model?.provider) onSetDefaultModel?.({ provider: model.provider, modelId: model.id });
  };

  return {
    modelOptions,
    selectedOption,
    modelLabel,
    selectModel,
    onSetDefault: onSetDefaultModel ? setDefault : undefined,
  };
}
