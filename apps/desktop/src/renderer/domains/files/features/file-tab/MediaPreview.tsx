import { AudioPreview } from "@renderer/ui/file/AudioPreview";
import type { FilePreviewProps } from "@renderer/ui/file/FilePreview";
import { ImagePreview } from "@renderer/ui/file/ImagePreview";
import { VideoPreview } from "@renderer/ui/file/VideoPreview";
import { isAudioFile, isVideoFile } from "../file-editor/monaco/editorLanguage";

type MediaPreviewProps = FilePreviewProps & { url: string };

/** Shows a media file with the preview its extension calls for. */
export function MediaPreview({ path, url, ...actions }: MediaPreviewProps) {
  if (isVideoFile(path)) return <VideoPreview path={path} dataUrl={url} {...actions} />;
  if (isAudioFile(path)) return <AudioPreview path={path} dataUrl={url} {...actions} />;
  return <ImagePreview path={path} dataUrl={url} {...actions} />;
}
