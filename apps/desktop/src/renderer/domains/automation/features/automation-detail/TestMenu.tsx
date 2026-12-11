import { Button, Divider, ListItemText, ListSubheader, Menu, MenuItem } from "@mui/material";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuZap } from "react-icons/lu";
import { useAutomationEventsQuery } from "../../hooks/useAutomations";
import { eventSummary } from "../../triggers/eventPayload";

type Props = {
  automation: Automation;
  disabled: boolean;
  onRunNow: () => void;
  onReplay: (eventId: string) => void;
};

/**
 * Tests an automation: "Run now" starts it from a manual event; when its trigger saw events, one of them can be
 * replayed so the run gets the same event data.
 */
export function TestMenu({ automation, disabled, onRunNow, onReplay }: Props) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const events = useAutomationEventsQuery(automation.id, anchor !== null).data ?? [];

  const close = () => setAnchor(null);

  return (
    <>
      <Button
        size="small"
        startIcon={<LuZap />}
        endIcon={<LuChevronDown size={12} />}
        onClick={(event) => setAnchor(event.currentTarget)}
        disabled={disabled}
      >
        {t("automation.actions.test")}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
        <MenuItem
          onClick={() => {
            close();
            onRunNow();
          }}
        >
          <ListItemText primary={t("automation.actions.runNow")} secondary={t("automation.test.runNowHint")} />
        </MenuItem>
        {events.length > 0
          ? [
              <Divider key="divider" />,
              <ListSubheader key="heading">{t("automation.test.replayHeading")}</ListSubheader>,
              ...events.map((event) => (
                <MenuItem
                  key={event.id}
                  onClick={() => {
                    close();
                    onReplay(event.id);
                  }}
                >
                  <ListItemText
                    primary={new Date(event.occurredAt).toLocaleString()}
                    secondary={[
                      t(`automation.event.source.${event.source}`, { defaultValue: event.source }),
                      eventSummary(event.payload),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                </MenuItem>
              )),
            ]
          : null}
      </Menu>
    </>
  );
}
