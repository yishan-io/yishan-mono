import { Box, Typography } from "@mui/material";
import { splitModelId, toModelOption } from "@renderer/domains/model";
import { clampThinkingLevel, formatSupportedThinkingLevels, isThinkingLevelSupported } from "@yishan-io/core/agentChat";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { AgentModel } from "../../chat/types";
import { AgentModelSelector } from "../select-model/AgentModelSelector";
import { useListedAgentModels } from "../select-model/useListedAgentModels";

type ModelThinkingSelectorProps = {
  model: string;
  thinking: string;
  onModelChange: (model: string) => void;
  onThinkingChange: (thinking: string) => void;
};

/**
 * Finds the fetched model entry that best matches a frontmatter model value.
 * The md file may write the model with or without the provider prefix (e.g.
 * "claude-sonnet-4-5", "anthropic/claude-sonnet-4-5", or
 * "openrouter/anthropic/claude-sonnet-4-5"), so exact id matching alone
 * would leave the picker showing a raw synthetic entry. Match the exact id
 * first, then the bare model key (everything after the first slash).
 */
function findMatchingModel(modelId: string, models: AgentModel[]): AgentModel | null {
  const trimmed = modelId.trim();
  if (trimmed === "") {
    return null;
  }
  const exact = models.find((candidate) => candidate.id === trimmed);
  if (exact) {
    return exact;
  }
  const modelKey = splitModelId(trimmed).modelKey;
  return (
    models.find((candidate) => candidate.id === modelKey) ??
    models.find((candidate) => candidate.id.endsWith(`/${modelKey}`)) ??
    null
  );
}

/**
 * Reuses the agent chat composer's model list + thinking level control so
 * agent definitions pick from the same provider-grouped model menu. The
 * selected model id ("provider/id") is stored in the role's frontmatter. An
 * empty model means the parent's model and level; a model without a level
 * runs at that model's default level.
 */
export function ModelThinkingSelector({
  model,
  thinking,
  onModelChange,
  onThinkingChange,
}: ModelThinkingSelectorProps) {
  const { t } = useTranslation();
  // When the list is unavailable the menu is empty, and thinking can still be chosen.
  const models = useListedAgentModels();

  // The md file may define the model with or without the provider prefix
  // (e.g. "claude-sonnet-4-5", "anthropic/claude-sonnet-4-5", or
  // "openrouter/anthropic/claude-sonnet-4-5"), so the seeded value is matched
  // leniently against the fetched list: exact id first, then by the model key
  // (the part after the first slash).
  const matchedModel = useMemo(() => (model === "" ? null : findMatchingModel(model, models)), [model, models]);

  // When the seeded model matches nothing in the fetched list (provider
  // removed, or list fetch failed), surface it as a synthetic option so the
  // configured value stays visible instead of showing a bare "Select model".
  // Provider is left unset so the shared picker infers it (prefix -> provider,
  // otherwise "other").
  const effectiveModels = useMemo(() => {
    if (model !== "" && !matchedModel) {
      return [{ id: model, name: toModelOption({ id: model, name: model }).name }, ...models];
    }
    return models;
  }, [matchedModel, model, models]);

  const currentModel = useMemo(
    () => matchedModel ?? effectiveModels.find((candidate) => candidate.id === model) ?? null,
    [effectiveModels, matchedModel, model],
  );

  const handleThinkingSelect = useCallback(
    (level: string) => {
      onThinkingChange(level);
    },
    [onThinkingChange],
  );

  const thinkingWarning = useMemo(() => {
    // Only warn when the model's real capability map is known; the full-list
    // fallback for models without map data must never be presented as fact.
    if (thinking === "" || !currentModel?.thinkingLevelMap || isThinkingLevelSupported(thinking, currentModel)) {
      return null;
    }
    const clamped = clampThinkingLevel(thinking, currentModel);
    return t("settings.customize.agents.dialogs.modelThinking.thinkingUnsupported", {
      level: thinking,
      model: currentModel.name,
      clamped,
    });
  }, [currentModel, t, thinking]);

  // Empty thinking reads as "off" in the shared control, so say what it means.
  const defaultLevelHint =
    thinking !== ""
      ? null
      : model === ""
        ? t("settings.customize.agents.dialogs.modelThinking.parentDefault")
        : t("settings.customize.agents.dialogs.modelThinking.modelDefault", {
            model: currentModel?.name ?? model,
          });

  return (
    <Box>
      <AgentModelSelector
        models={effectiveModels}
        currentModel={currentModel}
        thinkingLevel={thinking}
        onModelChange={(nextModel) => onModelChange(nextModel.id)}
        onThinkingLevelSelect={handleThinkingSelect}
      />
      {thinkingWarning ? (
        <Typography variant="caption" sx={{ color: "warning.main", display: "block", mt: 0.5 }}>
          {thinkingWarning}
        </Typography>
      ) : null}
      {defaultLevelHint ? (
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
          {defaultLevelHint}
        </Typography>
      ) : null}
      {currentModel?.thinkingLevelMap ? (
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.25 }}>
          {t("settings.customize.agents.dialogs.modelThinking.supportedLevels", {
            model: currentModel.name,
            levels: formatSupportedThinkingLevels(currentModel),
          })}
        </Typography>
      ) : null}
    </Box>
  );
}
