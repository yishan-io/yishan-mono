import { Alert, Link } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import type { GitHubStatus } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";

const GH_INSTALL_URL = "https://cli.github.com";

/** Why the workspace's pull requests cannot be read right now, and what fixes it. */
export function GitHubStatusAlert({ status }: { status: GitHubStatus }) {
  const { t } = useTranslation();

  switch (status.kind) {
    case "gh-not-installed":
      return (
        <Alert severity="warning">
          {t("workspace.pr.status.ghNotInstalled")}{" "}
          <Link component="button" variant="body2" onClick={() => void openLink({ url: GH_INSTALL_URL })}>
            {t("workspace.pr.status.installGh")}
          </Link>
        </Alert>
      );
    case "not-logged-in":
      return <Alert severity="warning">{t("workspace.pr.status.notLoggedIn")}</Alert>;
    case "rate-limited":
      return (
        <Alert severity="info">
          {status.retryAt
            ? t("workspace.pr.status.rateLimitedUntil", {
                time: new Date(status.retryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              })
            : t("workspace.pr.status.rateLimited")}
        </Alert>
      );
    case "network":
      return <Alert severity="info">{t("workspace.pr.status.offline")}</Alert>;
    default:
      return <Alert severity="error">{t("workspace.pr.status.other", { message: status.message })}</Alert>;
  }
}
