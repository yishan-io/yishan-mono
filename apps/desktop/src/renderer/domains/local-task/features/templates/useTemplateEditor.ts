import type { Template } from "@shared/contracts/generated/daemon";
import { useCallback, useState } from "react";
import { useLocalTaskTemplates, useSaveLocalTaskTemplates } from "../../hooks/useLocalTaskCatalogs";
import { MAX_CUSTOM_TEMPLATES, isBuiltInTemplate } from "./templateCollection";

/** Which template the editor dialog shows, and whether a new one can be added. */
export function useTemplateEditor() {
  const templatesQuery = useLocalTaskTemplates();
  const saveTemplates = useSaveLocalTaskTemplates();
  const templates = templatesQuery.data?.templates ?? null;
  const [isOpen, setIsOpen] = useState(false);
  // Kept after closing so the dialog does not change while it fades out.
  const [template, setTemplate] = useState<Template | null>(null);
  const customCount = templates?.filter((candidate) => !isBuiltInTemplate(candidate.id)).length ?? 0;

  const open = useCallback((nextTemplate: Template | null) => {
    setTemplate(nextTemplate);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  return {
    isOpen,
    template,
    open,
    close,
    canAdd: Boolean(templates) && !saveTemplates.isPending && customCount < MAX_CUSTOM_TEMPLATES,
  };
}
