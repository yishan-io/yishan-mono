import type { FileTreeDragEntry } from "@renderer/domains/files";
import type { ComposerAttachment } from "@renderer/ui/agent/AttachmentBlock";
import { generateId } from "@shared/ids/generateId";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { agentChatStore } from "../../../state/agentChatStore";
import { composerInboxStore } from "../../../state/composerInboxStore";

/** The files, pasted blocks and images that go with a chat's next prompt. */
export function useAttachments(tabId: string) {
  const { t } = useTranslation();
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const pendingImageIds = useRef(new Set<string>());

  useEffect(() => {
    const pending = pendingImageIds.current;
    return () => pending.clear();
  }, []);

  // Attachments sent to this chat from elsewhere (a page element) join the composer's.
  const inbox = composerInboxStore((state) => state.pending[tabId]);
  useEffect(() => {
    if (!inbox) return;
    composerInboxStore.getState().clear(tabId);
    setAttachments((current) => [...current, ...inbox.filter((sent) => !current.some((a) => a.id === sent.id))]);
  }, [inbox, tabId]);

  const addFile = useCallback((path: string, isDirectory = false) => {
    setAttachments((current) =>
      current.some((attachment) => attachment.kind === "file" && attachment.path === path)
        ? current
        : [...current, { kind: "file", id: generateId(), path, name: path.split(/[\\/]/).pop() ?? path, isDirectory }],
    );
  }, []);

  const addFiles = useCallback(
    (entries: FileTreeDragEntry[]) => {
      for (const entry of entries) addFile(entry.path, entry.isDirectory);
    },
    [addFile],
  );

  const addPastedText = useCallback((content: string) => {
    const lineCount = content.split("\n").filter((line) => line.trim()).length;
    setAttachments((current) => [...current, { kind: "paste", id: generateId(), content, lineCount }]);
  }, []);

  const addImages = useCallback(
    (files: File[]) => {
      for (const file of files) {
        const id = generateId();
        pendingImageIds.current.add(id);
        setAttachments((current) => [...current, { kind: "image", id, name: file.name, mimeType: file.type }]);
        const settle = (result: { data: string } | { error: string }) => {
          // The image was removed, or the chat was closed, while it was read.
          if (!pendingImageIds.current.delete(id)) return;
          setAttachments((current) => current.map((a) => (a.id === id ? { ...a, ...result } : a)));
          if ("error" in result) agentChatStore.getState().setTurnError(tabId, result.error);
        };
        void readBase64(file).then(
          (data) => settle({ data }),
          () => settle({ error: t("agentChat.attachment.readFailed", { name: file.name }) }),
        );
      }
    },
    [tabId, t],
  );

  const remove = useCallback((id: string) => {
    pendingImageIds.current.delete(id);
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }, []);

  return { attachments, addFile, addFiles, addPastedText, addImages, remove };
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      const data = url.slice(url.indexOf(",") + 1);
      if (data) resolve(data);
      else reject(new Error("The image is empty"));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
