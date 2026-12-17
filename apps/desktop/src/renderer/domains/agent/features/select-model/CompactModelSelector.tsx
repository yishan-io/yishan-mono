import { ModelMenuButton } from "@renderer/ui/agent/model-picker/ModelMenuButton";
import { findThinkingLevelOption, getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AgentModelSelectorProps } from "./AgentModelSelector";
import { ThinkingLevelChoices } from "./ThinkingLevelChoices";
import { thinkingLevelText } from "./ThinkingLevelControl";
import { useModelMenu } from "./useModelMenu";

/** One "model · level" trigger; its menu picks the model and, at its foot, the thinking level. */
export function CompactModelSelector(props: AgentModelSelectorProps) {
  const { currentModel, thinkingLevel, onThinkingLevelSelect, onAddProvider, defaultModel } = props;
  const { t } = useTranslation();
  const thinkingOptions = useMemo(() => getThinkingLevelOptions(currentModel), [currentModel]);
  const menu = useModelMenu(props);
  // A model with one level or none has nothing to pick, so the trigger shows its name alone.
  const canPickThinking = thinkingOptions.length > 1;
  const currentThinking = findThinkingLevelOption(thinkingOptions, thinkingLevel);
  const thinkingDetail = canPickThinking && currentThinking ? thinkingLevelText(t, currentThinking.label) : "";

  return (
    <ModelMenuButton
      options={menu.modelOptions}
      selected={menu.selectedOption}
      label={menu.modelLabel}
      detail={thinkingDetail}
      onSelect={menu.selectModel}
      onAddProvider={onAddProvider}
      defaultModel={defaultModel}
      onSetDefault={menu.onSetDefault}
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
