import { AudioPreview } from "../file-editor/AudioPreview";
import { ImagePreview } from "../file-editor/ImagePreview";
import { VideoPreview } from "../file-editor/VideoPreview";
import { isAudioFile, isVideoFile } from "../file-editor/monaco/editorLanguage";

type MediaPreviewProps = {
  path: string;
  url: string;
  onCopyPath?: (path: string) => void | Promise<void>;
  onOpenExternalApp?: (path: string) => void | Promise<void>;
  openExternalAppLabel?: string;
};

/** Shows a media file with the preview its extension calls for. */
export function MediaPreview({ path, url, ...actions }: MediaPreviewProps) {
  if (isVideoFile(path)) return <VideoPreview path={path} dataUrl={url} {...actions} />;
  if (isAudioFile(path)) return <AudioPreview path={path} dataUrl={url} {...actions} />;
  return <ImagePreview path={path} dataUrl={url} {...actions} />;
}
