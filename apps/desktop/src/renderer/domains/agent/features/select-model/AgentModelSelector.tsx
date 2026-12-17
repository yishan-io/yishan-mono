import { Box } from "@mui/material";
import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import type { AgentModel } from "../../chat/types";
import type { DefaultModel } from "../../queries/defaultModelQueries";
import { ThinkingLevelControl } from "./ThinkingLevelControl";
import { useModelMenu } from "./useModelMenu";

export type AgentModelSelectorProps = {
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
};

/** Picks a model and, beside it, its thinking level. */
export function AgentModelSelector(props: AgentModelSelectorProps) {
  const { currentModel, thinkingLevel, onThinkingLevelSelect, onAddProvider, defaultModel } = props;
  const thinkingOptions = useMemo(() => getThinkingLevelOptions(currentModel), [currentModel]);
  const menu = useModelMenu(props);

  return (
    <Box sx={{ display: "flex", alignItems: "center", columnGap: 3, rowGap: 1, flexWrap: "wrap" }}>
      <ModelMenuButton
        options={menu.modelOptions}
        selected={menu.selectedOption}
        label={menu.modelLabel}
        onSelect={menu.selectModel}
        onAddProvider={onAddProvider}
        defaultModel={defaultModel}
        onSetDefault={menu.onSetDefault}
      />
      <ThinkingLevelControl thinkingLevel={thinkingLevel} onSelect={onThinkingLevelSelect} options={thinkingOptions} />
    </Box>
  );
}
