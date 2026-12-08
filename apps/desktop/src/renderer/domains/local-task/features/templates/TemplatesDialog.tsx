import { AddButton } from "@renderer/ui/common/AddButton";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { useTranslation } from "react-i18next";
import { LuFileText } from "react-icons/lu";
import { TemplateEditorDialog } from "./TemplateEditorDialog";
import { TemplateList } from "./TemplateList";
import { useTemplateEditor } from "./useTemplateEditor";

type Props = {
  open: boolean;
  onClose: () => void;
};

/** Manages task templates over the dialog that opened it, so that dialog keeps its state. */
export function TemplatesDialog({ open, onClose }: Props) {
  const { t } = useTranslation();
  const editor = useTemplateEditor();

  return (
    <>
      <ContentDialog
        open={open}
        title={t("localTask.templates.settings.title")}
        icon={<LuFileText />}
        headerActions={
          <AddButton label={t("localTask.templates.add")} disabled={!editor.canAdd} onClick={() => editor.open(null)} />
        }
        onClose={onClose}
      >
        <TemplateList onOpen={editor.open} />
      </ContentDialog>
      <TemplateEditorDialog open={editor.isOpen} template={editor.template} onClose={editor.close} />
    </>
  );
}
