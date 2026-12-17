import { Box } from "@mui/material";
import { toModelOption } from "@renderer/domains/model";
import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import type { ModelPickerOption } from "@renderer/ui/agent/model-picker/modelOptions";
import { findThinkingLevelOption, getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AgentModel } from "../../chat/types";
import type { DefaultModel } from "../../queries/defaultModelQueries";
import { ThinkingLevelChoices } from "./ThinkingLevelChoices";
import { ThinkingLevelControl, thinkingLevelText } from "./ThinkingLevelControl";

type AgentModelSelectorProps = {
  models: AgentModel[];
  currentModel: AgentModel | null;
  thinkingLevel: string;
  onModelChange: (model: AgentModel) => void;
  /** Called with the chosen thinking level from the dropdown menu. */
  onThinkingLevelSelect: (level: string) => void;
  /** Invoked after the popup closes; opens the provider add flow. */
  onAddProvider?: () => void;
  /** Saved chat preference; controls are enabled only with onSetDefaultModel. */
  defaultModel?: DefaultModel;
  /** Updates future-chat preference without selecting a live-session model. */
  onSetDefaultModel?: (model: DefaultModel) => void;
  /** One "model · level" trigger with the levels in the menu (the composer); else two controls side by side. */
  compact?: boolean;
};

/** Picks a model and its thinking level. */
export function AgentModelSelector({
  models,
  currentModel,
  thinkingLevel,
  onModelChange,
  onThinkingLevelSelect,
  onAddProvider,
  defaultModel,
  onSetDefaultModel,
  compact = false,
}: AgentModelSelectorProps) {
  const { t } = useTranslation();
  const thinkingOptions = useMemo(() => getThinkingLevelOptions(currentModel), [currentModel]);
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

  // A model with one level or none has nothing to pick, so the trigger shows its name alone.
  const canPickThinking = thinkingOptions.length > 1;
  const currentThinking = findThinkingLevelOption(thinkingOptions, thinkingLevel);
  const thinkingDetail = canPickThinking && currentThinking ? thinkingLevelText(t, currentThinking.label) : "";

  const selectModel = (option: ModelPickerOption) => {
    const model = models.find(
      (candidate) =>
        candidate.id === option.id &&
        (candidate.provider?.trim().toLowerCase() || option.providerId) === option.providerId,
    );
    if (model) onModelChange(model);
  };

  const setDefaultModel = (option: ModelPickerOption) => {
    const model = models.find(
      (candidate) => candidate.id === option.id && candidate.provider?.trim().toLowerCase() === option.providerId,
    );
    if (model?.provider) onSetDefaultModel?.({ provider: model.provider, modelId: model.id });
  };

  const onSetDefault = onSetDefaultModel ? setDefaultModel : undefined;
  if (!compact) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", columnGap: 3, rowGap: 1, flexWrap: "wrap" }}>
        <ModelMenuButton
          options={modelOptions}
          selected={selectedOption}
          label={modelLabel}
          onSelect={selectModel}
          onAddProvider={onAddProvider}
          defaultModel={defaultModel}
          onSetDefault={onSetDefault}
        />
        <ThinkingLevelControl
          thinkingLevel={thinkingLevel}
          onSelect={onThinkingLevelSelect}
          options={thinkingOptions}
        />
      </Box>
    );
  }

  return (
    <ModelMenuButton
      options={modelOptions}
      selected={selectedOption}
      label={modelLabel}
      detail={thinkingDetail}
      onSelect={selectModel}
      onAddProvider={onAddProvider}
      defaultModel={defaultModel}
      onSetDefault={onSetDefault}
      menuFooter={
        canPickThinking
          ? (close) => (
              // The level is the menu's last choice, so picking it closes the menu; picking a model does not.
              <ThinkingLevelChoices
                thinkingLevel={thinkingLevel}
                options={thinkingOptions}
                onSelect={(level) => {
                  onThinkingLevelSelect(level);
                  close();
                }}
              />
            )
          : undefined
      }
    />
  );
}
