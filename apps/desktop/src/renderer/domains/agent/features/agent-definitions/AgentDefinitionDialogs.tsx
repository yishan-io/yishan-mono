import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@mui/material";
import { call } from "@renderer/rpc";
import type { PiAgentDetail, PiAgentInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";
import { CenteredSpinner } from "../../../../ui/components/CenteredSpinner";
import { FieldLabel } from "./AgentDefinitionFieldLabel";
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
    call("customize.agents.detail", { name: agent.name })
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
      await call("customize.agents.update", { name: agent.name, content, expectedOriginalContent: detail.content });
      onChanged("settings.customize.agents.messages.updated");
      onClose();
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={isSaving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
          {agent.official ? <LuBadgeCheck size={16} /> : <LuUser size={16} />}
          <Box component="span">{agent.name}</Box>
        </Box>
      </DialogTitle>
      <DialogContent dividers>
        {loadError ? <Alert severity="error">{loadError}</Alert> : null}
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
                sx={{ fontFamily: "monospace" }}
                slotProps={{
                  htmlInput: {
                    "aria-label": t("settings.customize.agents.dialogs.edit.contentLabel"),
                  },
                }}
              />
            </Box>
            {saveError ? <Alert severity="error">{saveError}</Alert> : null}
          </Box>
        ) : loadError ? null : (
          <CenteredSpinner />
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={isSaving}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          disabled={isSaving || !detail}
          data-testid="agent-detail-save"
          onClick={() => {
            if (agent.official) {
              setShowOverwriteConfirm(true);
              return;
            }
            void handleSave();
          }}
        >
          {t("common.actions.save")}
        </Button>
      </DialogActions>
      {showOverwriteConfirm ? (
        <Dialog open onClose={isSaving ? undefined : () => setShowOverwriteConfirm(false)} maxWidth="xs" fullWidth>
          <DialogTitle>{t("settings.customize.agents.dialogs.overwrite.title")}</DialogTitle>
          <DialogContent dividers>
            <Typography variant="body2">
              {t("settings.customize.agents.dialogs.overwrite.description", { name: agent.name })}
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button color="inherit" onClick={() => setShowOverwriteConfirm(false)} disabled={isSaving}>
              {t("common.actions.cancel")}
            </Button>
            <Button
              color="warning"
              variant="contained"
              disabled={isSaving}
              onClick={() => {
                setShowOverwriteConfirm(false);
                void handleSave();
              }}
            >
              {t("settings.customize.agents.dialogs.overwrite.confirm")}
            </Button>
          </DialogActions>
        </Dialog>
      ) : null}
    </Dialog>
  );
}
