import { Box, ButtonBase, InputBase } from "@mui/material";
import { splitModelId } from "@renderer/domains/model";
import { findThinkingLevelOption, getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import type { AgentModel } from "../../chat/types";
import { type DefaultModel, setDefaultModel, useDefaultModel } from "../../queries/defaultModelQueries";
import { agentSessionStore } from "../../state/agentSessionStore";
import { RoundButton } from "../agent-chat/chat/RoundButton";
import { CompactModelSelector } from "../select-model/CompactModelSelector";
import { useListedAgentModels } from "../select-model/useListedAgentModels";
import { CLAUDE_DEFAULT_MODEL, CLAUDE_START_MODELS } from "./claudeStartModels";

type Agent = "yishan" | "claude";

/** A new chat's thinking level until the user picks one; the composer starts at the same. */
const START_THINKING_LEVEL = "medium";

type Props = { workspaceId: string; cwd: string };

/**
 * Starts a chat from an empty workspace: type, pick the agent and its model (starting at the default each time),
 * send. The chat opens and the message goes out as its first prompt.
 */
export function StartChatComposer({ workspaceId, cwd }: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [agent, setAgent] = useState<Agent>("yishan");
  const [pickedModel, setPickedModel] = useState<AgentModel | null>(null);
  const [thinkingLevel, setThinkingLevel] = useState(START_THINKING_LEVEL);
  const listedModels = useListedAgentModels();
  const defaultModel = useDefaultModel();
  const isClaude = agent === "claude";
  const models = isClaude ? CLAUDE_START_MODELS : listedModels;
  const defaultListed = isClaude
    ? CLAUDE_DEFAULT_MODEL
    : defaultModel
      ? (listedModels.find((model) => model.id === `${defaultModel.provider}/${defaultModel.modelId}`) ?? null)
      : null;
  const currentModel = pickedModel ?? defaultListed;
  const canSend = text.trim().length > 0 && Boolean(cwd);

  // Each agent has its own models: a switch goes back to the new agent's default.
  const chooseAgent = (next: Agent) => {
    setAgent(next);
    setPickedModel(null);
  };

  const send = () => {
    const prompt = text.trim();
    if (!prompt || !cwd) return;
    if (isClaude) {
      // Claude Code keeps its own effort level until the chat runs; a picked alias other than its default is set.
      const picked = pickedModel && pickedModel !== CLAUDE_DEFAULT_MODEL ? pickedModel : null;
      agentSessionStore.getState().open({
        workspaceId,
        cwd,
        title: t("agentChat.claude.title"),
        agent: "claude",
        initialPrompt: prompt,
        ...(picked?.provider ? { initialModel: { provider: picked.provider, id: picked.id } } : {}),
      });
    } else {
      const level = findThinkingLevelOption(getThinkingLevelOptions(currentModel), thinkingLevel)?.level;
      const picked = pickedModel ? splitModelId(pickedModel.id) : null;
      agentSessionStore.getState().open({
        workspaceId,
        cwd,
        title: t("agentChat.title"),
        initialPrompt: prompt,
        ...(picked?.provider ? { initialModel: { provider: picked.provider, id: picked.modelKey } } : {}),
        ...(level ? { initialThinkingLevel: level } : {}),
      });
    }
    setText("");
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1,
        p: 1.5,
        pb: 1,
        bgcolor: "background.paper",
        border: 1,
        // After the border shorthand, which would reset the color.
        borderColor: "divider",
        borderRadius: "12px",
      }}
    >
      <InputBase
        multiline
        minRows={2}
        maxRows={10}
        autoFocus
        value={text}
        placeholder={t("launch.start.placeholder")}
        inputProps={{ "aria-label": t("launch.start.message") }}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        sx={{ fontSize: 15, px: 0.5 }}
      />
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, minHeight: 30 }}>
        <Box role="radiogroup" aria-label={t("launch.start.agent")} sx={{ display: "flex", gap: 0.25 }}>
          <AgentChoice
            label={t("launch.start.yishanAgent")}
            active={agent === "yishan"}
            onClick={() => chooseAgent("yishan")}
          />
          <AgentChoice
            label={t("launch.start.claudeCode")}
            active={agent === "claude"}
            onClick={() => chooseAgent("claude")}
          />
        </Box>
        {models.length > 0 ? (
          <Box sx={{ color: "text.secondary", minWidth: 0 }}>
            <CompactModelSelector
              models={models}
              currentModel={currentModel}
              thinkingLevel={thinkingLevel}
              onModelChange={setPickedModel}
              onThinkingLevelSelect={setThinkingLevel}
              // The default model is the Yishan agent's; Claude Code keeps its own.
              {...(!isClaude && defaultModel ? { defaultModel } : {})}
              {...(isClaude ? {} : { onSetDefaultModel: (model: DefaultModel) => void setDefaultModel(model) })}
            />
          </Box>
        ) : null}
        <Box sx={{ flex: 1 }} />
        <RoundButton label={t("agentChat.composer.submit")} tone="primary" size={30} disabled={!canSend} onClick={send}>
          <LuArrowUp size={16} />
        </RoundButton>
      </Box>
    </Box>
  );
}

function AgentChoice({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <ButtonBase
      role="radio"
      aria-checked={active}
      onClick={onClick}
      sx={{
        height: 26,
        px: 0.75,
        borderRadius: 1,
        fontSize: 12,
        // The picked agent sits on a soft fill, so the choice reads at a glance.
        color: active ? "text.primary" : "text.secondary",
        fontWeight: active ? 500 : 400,
        bgcolor: active ? "action.selected" : "transparent",
        "&:hover": { bgcolor: active ? "action.selected" : "action.hover", color: "text.primary" },
      }}
    >
      {label}
    </ButtonBase>
  );
}
