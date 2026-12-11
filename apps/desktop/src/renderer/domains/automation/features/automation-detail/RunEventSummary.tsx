import { Box, Collapse, Link, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { AutomationRun } from "@yishan-io/core/daemon/generated";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { eventPayloadRows } from "../../triggers/eventPayload";

type Props = { run: AutomationRun };

/** A webhook's body can be long: it scrolls in its own box. */
const payloadValueSx = { m: 0, maxHeight: 160, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word" };

/** What started a run (its event: source, time, what a test replayed) and the prompt the agent got. */
export function RunEventSummary({ run }: Props) {
  const { t } = useTranslation();
  const [showPrompt, setShowPrompt] = useState(false);
  const { event } = run;
  const source = t(`automation.event.source.${event.source}`, { defaultValue: event.source });
  const rows = eventPayloadRows(event.payload);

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
      {rows.length > 0 ? (
        <Box
          component="dl"
          data-testid="run-event-payload"
          sx={{ m: 0, mt: 0.5, display: "grid", gridTemplateColumns: "max-content 1fr", columnGap: 1.5, rowGap: 0.25 }}
        >
          {rows.map((row) => (
            <Fragment key={row.key}>
              <Typography component="dt" variant="caption" color="textSecondary">
                {t(`automation.event.payload.${row.key}`, { defaultValue: row.key })}
              </Typography>
              <Typography component="dd" variant="caption" sx={payloadValueSx}>
                {row.value}
              </Typography>
            </Fragment>
          ))}
        </Box>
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
