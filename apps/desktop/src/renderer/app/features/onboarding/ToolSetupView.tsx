import { ToolSetupPanel } from "@renderer/domains/settings";
import { useTranslation } from "react-i18next";
import { LuWrench } from "react-icons/lu";
import { OnboardingLayout } from "./OnboardingLayout";

type Props = {
  onDone: () => void;
};

/** The tool setup page: checks git, the GitHub CLI, Claude Code and the Yishan CLI, and says how to set up what is missing. */
export function ToolSetupView({ onDone }: Props) {
  const { t } = useTranslation();

  return (
    <OnboardingLayout
      icon={<LuWrench size={24} />}
      title={t("onboarding.toolSetup.title")}
      description={t("onboarding.toolSetup.description")}
      width={600}
    >
      <ToolSetupPanel onDone={onDone} />
    </OnboardingLayout>
  );
}
