import { Box, Collapse, Link, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { AutomationRun } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type Props = { run: AutomationRun };

/** What started a run (its event: source, time, what a test replayed) and the prompt the agent got. */
export function RunEventSummary({ run }: Props) {
  const { t } = useTranslation();
  const [showPrompt, setShowPrompt] = useState(false);
  const { event } = run;
  const source = t(`automation.event.source.${event.source}`, { defaultValue: event.source });

  return (
    <Box sx={{ px: 1.5, py: 1, borderBottom: "1px solid", borderColor: "divider" }} data-testid="run-event-summary">
      <Typography variant="body2" color="textSecondary">
        {t("automation.event.startedBy", { source, time: new Date(event.occurredAt).toLocaleString() })}
      </Typography>
      {event.replayOf ? (
        <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
          {t("automation.event.replayOf", { id: event.replayOf })}
        </Typography>
      ) : null}
      {run.skipReason ? (
        <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
          {t(`automation.runs.skipReason.${run.skipReason}`, { defaultValue: run.skipReason })}
        </Typography>
      ) : null}
      {run.prompt ? (
        <>
          <Link component="button" type="button" variant="caption" onClick={() => setShowPrompt((shown) => !shown)}>
            {showPrompt ? t("automation.event.hidePrompt") : t("automation.event.showPrompt")}
          </Link>
          <Collapse in={showPrompt}>
            <Box
              component="pre"
              sx={{ m: 0, mt: 0.5, fontFamily: MONO_FONT_FAMILY, fontSize: 12, whiteSpace: "pre-wrap" }}
            >
              {run.prompt}
            </Box>
          </Collapse>
        </>
      ) : null}
    </Box>
  );
}
