import { Alert, Box, TextField } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import type { PiAgentDetail, PiAgentInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";
import { AgentToolsEditor, sameToolList } from "./AgentToolsEditor";
import { ModelThinkingSelector } from "./ModelThinkingSelector";
import {
  type AgentFrontmatterChanges,
  applyFrontmatterMetadata,
  replaceAgentBody,
  splitAgentBody,
} from "./agentDefinitionFrontmatter";

type AgentDetailDialogProps = {
  agent: PiAgentInfo;
  onClose: () => void;
  onChanged: (messageKey: string) => void;
};

/**
 * Edit dialog for one agent definition. The frontmatter metadata (description,
 * model, thinking, tools) is managed through structured fields and the
 * markdown editor shows only the prompt body — never the frontmatter. On save
 * the dialog rebuilds the definition file from the structured fields + body,
 * rewriting only the fields the user changed so untouched frontmatter lines
 * stay verbatim.
 */
export function AgentDetailDialog({ agent, onClose, onChanged }: AgentDetailDialogProps) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<PiAgentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState("");
  const [thinking, setThinking] = useState("");
  const [tools, setTools] = useState<string[]>([]);
  const [initialBody, setInitialBody] = useState("");
  const [initialDescription, setInitialDescription] = useState("");
  const [initialModel, setInitialModel] = useState("");
  const [initialThinking, setInitialThinking] = useState("");
  const [initialTools, setInitialTools] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showOverwriteConfirm, setShowOverwriteConfirm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    daemonClient
      .call("customize.agents.detail", { name: agent.name })
      .then((result) => {
        if (cancelled) return;
        setDetail(result);
        const nextBody = splitAgentBody(result.content);
        setBody(nextBody);
        setDescription(result.description);
        setModel(result.model);
        setThinking(result.thinking);
        setTools(result.tools);
        setInitialBody(nextBody);
        setInitialDescription(result.description);
        setInitialModel(result.model);
        setInitialThinking(result.thinking);
        setInitialTools(result.tools);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(getErrorMessage(error));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [agent.name]);

  const handleSave = async () => {
    if (!detail) {
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      // Rebuild the definition file from the structured fields + body. Only
      // fields the user actually changed are folded into the frontmatter;
      // otherwise the file (as edited) stays authoritative and is never
      // rewritten with the seeded effective values.
      const changes: AgentFrontmatterChanges = {};
      if (description.trim() !== initialDescription) {
        changes.description = description;
      }
      if (model.trim() !== initialModel) {
        changes.model = model;
      }
      if (thinking !== initialThinking) {
        changes.thinking = thinking;
      }
      if (!sameToolList(tools, initialTools)) {
        changes.tools = tools;
      }
      let content = detail.content;
      if (Object.keys(changes).length > 0) {
        content = applyFrontmatterMetadata(content, changes);
      }
      if (body !== initialBody) {
        content = replaceAgentBody(content, body);
      }
      await daemonClient.call("customize.agents.update", {
        name: agent.name,
        content,
        expectedOriginalContent: detail.content,
      });
      onChanged("settings.customize.agents.messages.updated");
      onClose();
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormDialog
      open
      title={
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
          {agent.official ? <LuBadgeCheck size={16} /> : <LuUser size={16} />}
          <Box component="span">{agent.name}</Box>
        </Box>
      }
      error={loadError ?? saveError}
      submitLabel={t("common.actions.save")}
      canSubmit={Boolean(detail)}
      busy={isSaving}
      maxWidth="md"
      onSubmit={() => {
        if (agent.official) {
          setShowOverwriteConfirm(true);
          return;
        }
        void handleSave();
      }}
      onClose={onClose}
    >
      {detail ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {agent.official ? (
            <Alert severity="info">{t("settings.customize.agents.dialogs.edit.officialHint")}</Alert>
          ) : null}
          <Box>
            <FieldLabel>{t("settings.customize.agents.dialogs.edit.descriptionLabel")}</FieldLabel>
            <TextField
              multiline
              minRows={2}
              maxRows={4}
              fullWidth
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
              }}
              slotProps={{
                htmlInput: {
                  "aria-label": t("settings.customize.agents.dialogs.edit.descriptionLabel"),
                },
              }}
            />
          </Box>
          <ModelThinkingSelector
            model={model}
            thinking={thinking}
            onModelChange={setModel}
            onThinkingChange={setThinking}
          />
          <Box>
            <FieldLabel>{t("settings.customize.agents.dialogs.toolsLabel")}</FieldLabel>
            <AgentToolsEditor
              tools={tools}
              onChange={(nextTools) => {
                setTools(nextTools);
              }}
            />
          </Box>
          <Box>
            <FieldLabel>{t("settings.customize.agents.dialogs.edit.contentLabel")}</FieldLabel>
            <TextField
              multiline
              minRows={8}
              maxRows={16}
              fullWidth
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
              }}
              sx={{ fontFamily: MONO_FONT_FAMILY }}
              slotProps={{
                htmlInput: {
                  "aria-label": t("settings.customize.agents.dialogs.edit.contentLabel"),
                },
              }}
            />
          </Box>
        </Box>
      ) : loadError ? null : (
        <CenteredSpinner />
      )}
      <ConfirmDialog
        open={showOverwriteConfirm}
        title={t("settings.customize.agents.dialogs.overwrite.title")}
        description={t("settings.customize.agents.dialogs.overwrite.description", { name: agent.name })}
        confirmLabel={t("settings.customize.agents.dialogs.overwrite.confirm")}
        confirmColor="warning"
        onCancel={() => setShowOverwriteConfirm(false)}
        onConfirm={() => {
          setShowOverwriteConfirm(false);
          void handleSave();
        }}
      />
    </FormDialog>
  );
}
