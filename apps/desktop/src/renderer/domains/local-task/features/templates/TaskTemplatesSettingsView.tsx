import { AddButton } from "@renderer/ui/common/AddButton";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { TemplateEditorDialog } from "./TemplateEditorDialog";
import { TemplateList } from "./TemplateList";
import { MAX_CUSTOM_TEMPLATES } from "./templateCollection";
import { useTemplateEditor } from "./useTemplateEditor";

/** The settings page for task templates. */
export function TaskTemplatesSettingsView() {
  const { t } = useTranslation();
  const editor = useTemplateEditor();

  return (
    <>
      <SettingsSectionHeader
        title={t("localTask.templates.settings.title")}
        description={t("localTask.templates.settings.description", { max: MAX_CUSTOM_TEMPLATES })}
        action={
          <AddButton label={t("localTask.templates.add")} disabled={!editor.canAdd} onClick={() => editor.open(null)} />
        }
      />
      <SettingsCard>
        <TemplateList onOpen={editor.open} />
      </SettingsCard>
      <TemplateEditorDialog open={editor.isOpen} template={editor.template} onClose={editor.close} />
    </>
  );
}
