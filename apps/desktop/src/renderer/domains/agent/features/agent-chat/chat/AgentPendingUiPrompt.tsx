import {
  Box,
  Button,
  Checkbox,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useDisplayPreference } from "@renderer/domains/preferences";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentPendingUiRequest } from "../../../chat/types";
import { chatPreference } from "../../../queries/chatPreference";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";

type AgentPendingUiPromptProps = {
  request: AgentPendingUiRequest;
  onCancel: () => Promise<void> | void;
  onConfirm: (input: { value?: string; confirmed?: boolean }) => Promise<void> | void;
  onSelectCustomResponse: (value: string) => Promise<void> | void;
};

/** Asks the user what the agent wants to know, inside the chat. One prompt answers one request. */
export function AgentPendingUiPrompt(props: AgentPendingUiPromptProps) {
  const { request } = props;
  const { t } = useTranslation();
  const { width } = useDisplayPreference(chatPreference);
  const isFixedWidth = width === "fixed";

  return (
    <Box
      data-testid="agent-pending-ui-prompt"
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: isFixedWidth ? 2 : 1,
        bgcolor: "background.paper",
        boxShadow: "0 -4px 16px 0 rgba(0,0,0,0.12)",
        px: 1.5,
        py: 1.25,
        mb: 1,
        ...(isFixedWidth
          ? {
              alignSelf: "center",
              maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
              width: "calc(100% - 32px)",
            }
          : { mx: 2 }),
      }}
    >
      <Stack
        direction="row"
        spacing={1.25}
        sx={{
          alignItems: "flex-start",
        }}
      >
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            mt: 0.25,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1 }}>
            ?
          </Typography>
        </Box>
        <Stack spacing={2} sx={{ width: "100%", minWidth: 0 }}>
          <Box>
            {request.originRole ? (
              <Typography variant="caption" color="textSecondary" component="div" sx={{ mb: 0.25 }}>
                {t("agentChat.askUser.prompt.fromSubagent", { role: request.originRole })}
              </Typography>
            ) : null}
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {request.title}
            </Typography>
            {request.message ? (
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  whiteSpace: "pre-wrap",
                  mt: 0.5,
                }}
              >
                {request.message}
              </Typography>
            ) : null}
          </Box>

          <PromptBody {...props} />
        </Stack>
      </Stack>
    </Box>
  );
}

function PromptBody({ request, onCancel, onConfirm, onSelectCustomResponse }: AgentPendingUiPromptProps) {
  const { t } = useTranslation();
  // Kept here so that the ticks are still there after a look at the custom response.
  const [picked, setPicked] = useState<number[]>([]);
  const [isCustomResponse, setIsCustomResponse] = useState(false);
  const isMultiple = request.method === "input" && request.selectionMode === "multiple" && Boolean(request.options);

  if (request.method === "confirm") {
    return (
      <Stack direction="row" spacing={1}>
        <Button color="primary" size="small" variant="contained" onClick={() => void onConfirm({ confirmed: true })}>
          {t("common.actions.confirm")}
        </Button>
        <Button size="small" variant="outlined" onClick={() => void onConfirm({ confirmed: false })}>
          {t("agentChat.askUser.prompt.decline")}
        </Button>
        <CancelButton onCancel={onCancel} />
      </Stack>
    );
  }

  if (isCustomResponse) {
    return (
      <TextResponse
        request={request}
        isMultiline
        onSubmit={(value) => void (request.method === "select" ? onSelectCustomResponse(value) : onConfirm({ value }))}
        onBack={() => setIsCustomResponse(false)}
        onCancel={onCancel}
      />
    );
  }

  if (request.method === "select" || isMultiple) {
    return (
      <Choices
        request={request}
        isMultiple={isMultiple}
        picked={picked}
        onPick={setPicked}
        onChoose={(value) => void onConfirm({ value })}
        onCustomResponse={() => setIsCustomResponse(true)}
        onCancel={onCancel}
      />
    );
  }

  return (
    <TextResponse
      request={request}
      isMultiline={request.method === "editor"}
      onSubmit={(value) => void onConfirm({ value })}
      onCancel={onCancel}
    />
  );
}

type ChoicesProps = {
  request: AgentPendingUiRequest;
  isMultiple: boolean;
  picked: number[];
  onPick: (picked: number[]) => void;
  onChoose: (value: string) => void;
  onCustomResponse: () => void;
  onCancel: () => void;
};

/** The options to pick from. One pick answers a single choice; several are ticked and then confirmed. */
function Choices({ request, isMultiple, picked, onPick, onChoose, onCustomResponse, onCancel }: ChoicesProps) {
  const { t } = useTranslation();

  const toggle = (index: number) =>
    onPick(
      picked.includes(index) ? picked.filter((other) => other !== index) : [...picked, index].sort((a, b) => a - b),
    );

  return (
    <Stack spacing={1}>
      <List
        disablePadding
        sx={{ border: 1, borderColor: "divider", borderRadius: 1, overflow: "hidden", width: "100%" }}
      >
        {request.options?.map(({ index, value, label, description }) => {
          // Several picks are answered by number, so an option without one cannot be picked.
          if (isMultiple && index === undefined) return null;
          return (
            <ListItemButton
              key={value}
              onClick={() => (isMultiple && index !== undefined ? toggle(index) : onChoose(value))}
              divider
              sx={{ width: "100%", alignItems: "flex-start", px: 1.5 }}
            >
              {isMultiple && index !== undefined ? (
                <ListItemIcon sx={{ minWidth: 36 }}>
                  <Checkbox edge="start" checked={picked.includes(index)} tabIndex={-1} disableRipple />
                </ListItemIcon>
              ) : null}
              <ListItemText
                primary={label}
                secondary={description?.trim() ? description : undefined}
                slotProps={{
                  primary: { variant: "body2" },
                  secondary: { variant: "caption", color: "text.secondary" },
                }}
                sx={{ my: 0 }}
              />
            </ListItemButton>
          );
        })}
        {request.allowFreeform ? (
          <ListItemButton onClick={onCustomResponse} sx={{ width: "100%", alignItems: "flex-start", px: 1.5 }}>
            <ListItemText
              primary={t("agentChat.askUser.prompt.customResponse")}
              slotProps={{ primary: { variant: "body2" } }}
              sx={{ my: 0 }}
            />
          </ListItemButton>
        ) : null}
      </List>
      <Stack direction="row" spacing={1}>
        {isMultiple ? (
          <Button
            color="primary"
            size="small"
            variant="contained"
            disabled={picked.length === 0}
            onClick={() => onChoose(picked.join(", "))}
          >
            {t("common.actions.confirm")}
          </Button>
        ) : null}
        <CancelButton onCancel={onCancel} />
      </Stack>
    </Stack>
  );
}

type TextResponseProps = {
  request: AgentPendingUiRequest;
  isMultiline: boolean;
  onSubmit: (value: string) => void;
  /** Returns to the options the request also offers. */
  onBack?: () => void;
  onCancel: () => void;
};

function TextResponse({ request, isMultiline, onSubmit, onBack, onCancel }: TextResponseProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(request.prefill ?? "");

  return (
    <Stack spacing={1}>
      <TextField
        fullWidth
        multiline={isMultiline}
        minRows={request.method === "editor" ? 6 : 3}
        placeholder={request.placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Stack direction="row" spacing={1}>
        <Button color="primary" size="small" variant="contained" onClick={() => onSubmit(draft)}>
          {t("common.actions.submit")}
        </Button>
        {onBack ? (
          <Button size="small" variant="text" color="inherit" onClick={onBack}>
            {t("common.actions.back")}
          </Button>
        ) : null}
        <CancelButton onCancel={onCancel} />
      </Stack>
    </Stack>
  );
}

function CancelButton({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();

  return (
    <Button size="small" variant="text" color="inherit" onClick={() => void onCancel()}>
      {t("common.actions.cancel")}
    </Button>
  );
}
