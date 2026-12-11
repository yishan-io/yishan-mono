import { Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { AutomationAction } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { describeAction } from "../../triggers/triggerDisplay";
import { FieldRow } from "./FieldRow";

type Props = { action: AutomationAction };

const textSx = { color: "text.secondary", whiteSpace: "pre-wrap", wordBreak: "break-word" } as const;

/** One field of the action: a label and its text, or nothing when the text is empty. */
function TextRow({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  if (!children) return null;
  return (
    <FieldRow label={label}>
      <Typography variant="body2" sx={mono ? { fontFamily: MONO_FONT_FAMILY } : textSx}>
        {children}
      </Typography>
    </FieldRow>
  );
}

/** The action of an automation, read-only: its kind and the settings of that kind. */
export function ActionSummaryFields({ action }: Props) {
  const { t } = useTranslation();
  const { agentRun, delegate, notify } = action;
  const agentName = (kind: string | undefined) => (kind ? t(`common.agents.${kind}`, { defaultValue: kind }) : "");
  const field = (key: string) => t(`automation.detail.fields.${key}`);

  return (
    <>
      <FieldRow label={field("action")}>
        <Typography variant="body2">{describeAction(action, t)}</Typography>
      </FieldRow>
      {agentRun ? <TextRow label={field("model")}>{agentRun.model}</TextRow> : null}
      {agentRun ? (
        <TextRow label={field("command")} mono>
          {agentRun.command}
        </TextRow>
      ) : null}
      {agentRun ? <TextRow label={field("prompt")}>{agentRun.prompt}</TextRow> : null}
      {delegate ? (
        <>
          <TextRow label={field("agent")}>{agentName(delegate.agentKind)}</TextRow>
          <TextRow label={field("model")}>{delegate.model}</TextRow>
          <TextRow label={field("sourceBranch")}>{delegate.sourceBranch}</TextRow>
          <TextRow label={field("prompt")}>{delegate.prompt}</TextRow>
        </>
      ) : null}
      {notify ? (
        <>
          <TextRow label={field("notifyTitle")}>{notify.title}</TextRow>
          <TextRow label={field("notifyMessage")}>{notify.message}</TextRow>
        </>
      ) : null}
    </>
  );
}
