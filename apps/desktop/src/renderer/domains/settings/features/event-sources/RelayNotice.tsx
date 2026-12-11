import { Alert, Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { RelayNeed } from "./relayNeed";

/** Where the user can fix each need; a computer without a relay cannot be fixed here. */
const FIX_TABS: Partial<Record<RelayNeed, string>> = {
  signIn: "account",
  remoteAccess: "daemon",
  connection: "daemon",
};

/** Says why requests to the webhooks do not arrive now, with a way to the page that fixes it. */
export function RelayNotice({ need }: { need: RelayNeed }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tab = FIX_TABS[need];

  return (
    <Alert
      severity={need === "unavailable" ? "info" : "warning"}
      action={
        tab ? (
          <Button size="small" color="inherit" onClick={() => navigate(`/settings?tab=${tab}`)}>
            {t(`settings.eventSources.needs.${need}.action`)}
          </Button>
        ) : undefined
      }
    >
      {t(`settings.eventSources.needs.${need}.message`)}
    </Alert>
  );
}
