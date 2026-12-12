import { Stack } from "@mui/material";
import { GitHubSection, WebhooksSection } from "@renderer/domains/automation";
import { sessionStore, useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { relayQueries } from "../../queries/relayQueries";
import { RelayNotice } from "./RelayNotice";
import { relayNeedOf } from "./relayNeed";

/** The sources outside this computer that can start automations, and what they need to reach it. */
export function EventSourcesSettingsView() {
  const status = useQuery(relayQueries.status(useQueryScope())).data;
  const account = sessionStore((state) => state.status);
  const need = relayNeedOf(status, account === "signed-out" || account === "expired");

  // A webhook can be made while remote access is off; its requests arrive once it is on.
  const canCreate = need !== "unavailable" && need !== "signIn";

  return (
    <Stack spacing={2}>
      {need ? <RelayNotice need={need} /> : null}
      <GitHubSection canInstall={canCreate} />
      <WebhooksSection canCreate={canCreate} />
    </Stack>
  );
}
