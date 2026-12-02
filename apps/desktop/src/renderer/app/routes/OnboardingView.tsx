import { CreateProjectFormView } from "@renderer/domains/workspace";
import { useTranslation } from "react-i18next";
import { LuFolderGit2 } from "react-icons/lu";

import { sessionStore } from "@renderer/domains/session";
import { OnboardingLayout } from "./OnboardingLayout";

/** Renders the first-run project creation view for organizations without projects. */
export function OnboardingView() {
  const { t } = useTranslation();
  const organizations = sessionStore((state) => state.organizations);
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId);
  const selectedOrganization = organizations.find((organization) => organization.id === selectedOrganizationId);

  return (
    <OnboardingLayout
      icon={<LuFolderGit2 size={24} />}
      title={t("onboarding.firstProject.title")}
      description={t("onboarding.firstProject.description", {
        organizationName: selectedOrganization?.name ?? t("org.defaultWorkspaceName"),
      })}
      width={560}
    >
      <CreateProjectFormView
        onCreated={() => undefined}
        submitLabel={t("onboarding.firstProject.submit")}
        autoFocus={false}
      />
    </OnboardingLayout>
  );
}
