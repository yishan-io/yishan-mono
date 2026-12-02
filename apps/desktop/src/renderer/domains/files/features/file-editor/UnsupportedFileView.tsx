import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "@renderer/ui/file/FilePreview";
import { PiCubeThin } from "react-icons/pi";

type Props = FilePreviewProps & {
  title: string;
  description: string;
  hint?: string;
};

/** Shown for a file the editor does not support. */
export function UnsupportedFileView({ title, description, hint, ...toolbar }: Props) {
  return (
    <FilePreview {...toolbar}>
      <FilePreviewMessage icon={PiCubeThin} title={title} description={description} hint={hint} />
    </FilePreview>
  );
}
