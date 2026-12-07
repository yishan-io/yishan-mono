import { useTranslation } from "react-i18next";
import { LuFileQuestion } from "react-icons/lu";
import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "./FilePreview";

type Props = FilePreviewProps & {
  /** Why the file cannot be shown. */
  reason: "type" | "size";
};

/** Shown for a file the editor does not support. */
export function UnsupportedFileView({ reason, ...toolbar }: Props) {
  const { t } = useTranslation();
  const isSize = reason === "size";

  return (
    <FilePreview {...toolbar}>
      <FilePreviewMessage
        icon={LuFileQuestion}
        title={t("files.unsupported.title")}
        description={t(isSize ? "files.unsupported.descriptionLarge" : "files.unsupported.description")}
        hint={t(isSize ? "files.unsupported.hintLarge" : "files.unsupported.hint")}
      />
    </FilePreview>
  );
}
