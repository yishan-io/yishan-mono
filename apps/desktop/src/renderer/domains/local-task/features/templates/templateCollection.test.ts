import { describe, expect, it } from "vitest";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";
import {
  MAX_CUSTOM_TEMPLATES,
  MAX_TEMPLATE_CONTENT_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  removeTemplate,
  upsertTemplate,
  validateTemplateDraft,
} from "./templateCollection";

const bug = { id: "bug", name: "Bug", content: "## Reproduction" };

describe("validateTemplateDraft", () => {
  const templates = [DEFAULT_LOCAL_TASK_TEMPLATE, bug];

  it("accepts a draft within the daemon limits", () => {
    expect(validateTemplateDraft(templates, { id: "new", name: "Feature", content: "## Goal" }, true)).toBeNull();
  });

  it("requires a name and content", () => {
    expect(validateTemplateDraft(templates, { id: "new", name: "  ", content: "x" }, true)).toBe("nameRequired");
    expect(validateTemplateDraft(templates, { id: "new", name: "x", content: " \n" }, true)).toBe("contentRequired");
  });

  it("counts characters, not UTF-16 units, against the length limits", () => {
    const emojiName = "😀".repeat(MAX_TEMPLATE_NAME_LENGTH);
    expect(validateTemplateDraft(templates, { id: "new", name: emojiName, content: "x" }, true)).toBeNull();
    expect(validateTemplateDraft(templates, { id: "new", name: `${emojiName}a`, content: "x" }, true)).toBe(
      "nameTooLong",
    );
    const content = "a".repeat(MAX_TEMPLATE_CONTENT_LENGTH + 1);
    expect(validateTemplateDraft(templates, { id: "new", name: "x", content }, true)).toBe("contentTooLong");
  });

  it("rejects a new template past the custom template limit but still allows edits", () => {
    const full = [
      DEFAULT_LOCAL_TASK_TEMPLATE,
      ...Array.from({ length: MAX_CUSTOM_TEMPLATES }, (_, index) => ({
        id: `t${index}`,
        name: `T${index}`,
        content: "x",
      })),
    ];
    expect(validateTemplateDraft(full, { id: "new", name: "New", content: "x" }, true)).toBe("tooMany");
    expect(validateTemplateDraft(full, { id: "t0", name: "Renamed", content: "x" }, false)).toBeNull();
  });
});

describe("upsertTemplate", () => {
  it("appends a new template and replaces an existing one in place", () => {
    const added = upsertTemplate([DEFAULT_LOCAL_TASK_TEMPLATE], bug);
    expect(added).toEqual([DEFAULT_LOCAL_TASK_TEMPLATE, bug]);
    const edited = { ...bug, name: "Bug report" };
    expect(upsertTemplate(added, edited)).toEqual([DEFAULT_LOCAL_TASK_TEMPLATE, edited]);
  });
});

describe("removeTemplate", () => {
  it("falls back to the built-in template when the agent default is removed", () => {
    expect(removeTemplate([DEFAULT_LOCAL_TASK_TEMPLATE, bug], "bug", "bug")).toEqual({
      templates: [DEFAULT_LOCAL_TASK_TEMPLATE],
      agentDefaultId: DEFAULT_LOCAL_TASK_TEMPLATE.id,
    });
  });

  it("keeps another agent default", () => {
    const feature = { id: "feature", name: "Feature", content: "x" };
    expect(removeTemplate([DEFAULT_LOCAL_TASK_TEMPLATE, bug, feature], "feature", "bug").agentDefaultId).toBe(
      "feature",
    );
  });
});
