import { Box } from "@mui/material";
import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import type { ModelPickerOption } from "@renderer/ui/agent/model-picker/modelOptions";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AgentModel } from "../../../../domains/agent/chat/agentChatTypes";
import { getSupportedThinkingLevels } from "../../providers/agentThinkingLevels";
import { buildModelPickerOption } from "../../providers/modelPicker";
import type { AgentDefaultModel } from "../../state/agentSettingsStore";
import { ThinkingLevelControl } from "./ThinkingLevelControl";
import { formatAgentModelLabel } from "./helpers";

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
  defaultModel?: AgentDefaultModel;
  /** Updates future-chat preference without selecting a live-session model. */
  onSetDefaultModel?: (model: AgentDefaultModel) => void;
};

function buildAgentModelOptions(models: AgentModel[]) {
  return models.map((model) =>
    buildModelPickerOption({
      id: model.id,
      name: model.name,
      providerId: model.provider?.trim(),
    }),
  );
}

/** Model selector dropdown with thinking level picker. */
export function AgentModelSelector({
  models,
  currentModel,
  thinkingLevel,
  onModelChange,
  onThinkingLevelSelect,
  onAddProvider,
  defaultModel,
  onSetDefaultModel,
}: AgentModelSelectorProps) {
  const { t } = useTranslation();
  const modelLabel = currentModel ? formatAgentModelLabel(currentModel) : t("agentChat.composer.selectModel");
  const supportedLevels = useMemo(() => getSupportedThinkingLevels(currentModel), [currentModel]);
  const modelOptions = useMemo(() => buildAgentModelOptions(models), [models]);
  const selectedOption =
    modelOptions.find(
      (option) =>
        option.id === currentModel?.id &&
        (!currentModel.provider || option.providerId === currentModel.provider.trim().toLowerCase()),
    ) ?? null;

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

  return (
    <Box sx={{ display: "flex", alignItems: "center", columnGap: 3, rowGap: 1, flexWrap: "wrap" }}>
      <ModelMenuButton
        options={modelOptions}
        selected={selectedOption}
        label={modelLabel}
        onSelect={selectModel}
        onAddProvider={onAddProvider}
        defaultModel={defaultModel}
        onSetDefault={onSetDefaultModel ? setDefaultModel : undefined}
      />
      <ThinkingLevelControl
        thinkingLevel={thinkingLevel}
        onSelect={onThinkingLevelSelect}
        supportedLevels={supportedLevels}
      />
    </Box>
  );
}
