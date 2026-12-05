import { CreateProjectForm } from "@renderer/domains/workspace";
import { useTranslation } from "react-i18next";
import { LuFolderGit2 } from "react-icons/lu";

import { OnboardingLayout } from "./OnboardingLayout";

/** Renders the first-run project creation view while there are no projects. */
export function OnboardingView() {
  const { t } = useTranslation();

  return (
    <OnboardingLayout
      icon={<LuFolderGit2 size={24} />}
      title={t("onboarding.firstProject.title")}
      description={t("onboarding.firstProject.description")}
      width={560}
    >
      <CreateProjectForm
        onCreated={() => undefined}
        submitLabel={t("onboarding.firstProject.submit")}
        autoFocus={false}
      />
    </OnboardingLayout>
  );
}
