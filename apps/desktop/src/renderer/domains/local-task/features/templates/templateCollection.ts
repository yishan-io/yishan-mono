import type { LocalTaskSetTemplatesParams, Template } from "@shared/contracts/generated/daemon";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";

/** The daemon's limits (apps/cli/internal/localtask/templates.go); custom templates only, lengths in characters. */
export const MAX_CUSTOM_TEMPLATES = 20;
export const MAX_TEMPLATE_NAME_LENGTH = 100;
export const MAX_TEMPLATE_CONTENT_LENGTH = 10_000;

/** Why a template draft cannot be saved, as a `localTask.templates.errors.*` key. */
export type TemplateDraftError = "nameRequired" | "contentRequired" | "nameTooLong" | "contentTooLong" | "tooMany";

export function isBuiltInTemplate(templateId: string): boolean {
  return templateId === DEFAULT_LOCAL_TASK_TEMPLATE.id;
}

function characterCount(value: string): number {
  return [...value].length;
}

/** Checks a draft against the daemon's limits before it is saved; `isNew` counts it against the template limit. */
export function validateTemplateDraft(
  templates: Template[],
  draft: Template,
  isNew: boolean,
): TemplateDraftError | null {
  if (!draft.name.trim()) return "nameRequired";
  if (!draft.content.trim()) return "contentRequired";
  if (characterCount(draft.name.trim()) > MAX_TEMPLATE_NAME_LENGTH) return "nameTooLong";
  if (characterCount(draft.content) > MAX_TEMPLATE_CONTENT_LENGTH) return "contentTooLong";
  const customCount = templates.filter((template) => !isBuiltInTemplate(template.id)).length;
  if (isNew && customCount >= MAX_CUSTOM_TEMPLATES) return "tooMany";
  return null;
}

/** The collection with the template added, or replaced when its id is already there. */
export function upsertTemplate(templates: Template[], template: Template): Template[] {
  if (!templates.some((candidate) => candidate.id === template.id)) return [...templates, template];
  return templates.map((candidate) => (candidate.id === template.id ? template : candidate));
}

/** The collection without the template; the built-in template becomes the agent default when it was the default. */
export function removeTemplate(
  templates: Template[],
  agentDefaultId: string,
  templateId: string,
): LocalTaskSetTemplatesParams {
  return {
    templates: templates.filter((template) => template.id !== templateId),
    agentDefaultId: agentDefaultId === templateId ? DEFAULT_LOCAL_TASK_TEMPLATE.id : agentDefaultId,
  };
}
