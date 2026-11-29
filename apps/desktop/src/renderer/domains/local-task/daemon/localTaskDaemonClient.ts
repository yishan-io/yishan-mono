import { type DaemonRequest, request } from "@renderer/rpc";
import type {
  CreateLocalTaskInput,
  LocalTask,
  LocalTaskContextDetails,
  LocalTaskDetails,
  LocalTaskFilters,
  LocalTaskListProjection,
  LocalTaskSearchResult,
  LocalTaskSetTemplatesInput,
  LocalTaskStatus,
  LocalTaskTagCatalogEntry,
  LocalTaskTagRenameResult,
  LocalTaskTemplatesResult,
  LocalTaskWorkspaceLink,
  UpdateLocalTaskInput,
} from "../localTaskTypes";

function mapTagIDsToRefs<Input extends { tagIds?: string[] }>(
  input: Input,
): Omit<Input, "tagIds"> & { tagRefs?: { id: string }[] } {
  const { tagIds, ...legacyInput } = input;
  if (tagIds === undefined) return legacyInput;
  return { ...legacyInput, tagRefs: tagIds.map((id) => ({ id })) };
}

/** Typed adapter for the daemon's complete `localTask.*` RPC namespace. Results are trusted as typed. */
export class DaemonLocalTaskClient {
  constructor(private readonly invoke: DaemonRequest) {}

  /** Loads the user's personal task templates and agent default. */
  getTemplates(): Promise<LocalTaskTemplatesResult> {
    return this.invoke("localTask.getTemplates", {});
  }

  /** Replaces the full custom task template collection and agent default. */
  setTemplates(input: LocalTaskSetTemplatesInput): Promise<LocalTaskTemplatesResult> {
    return this.invoke("localTask.setTemplates", input);
  }

  /** Creates one Local Task. */
  create(input: CreateLocalTaskInput): Promise<LocalTask> {
    return this.invoke("localTask.create", mapTagIDsToRefs(input));
  }

  /** Loads one Local Task by ID. */
  get(taskId: string): Promise<LocalTask> {
    return this.invoke("localTask.get", { id: taskId });
  }

  /** Loads a Local Task with daemon-resolved project and workspace display metadata. */
  getDetails(taskId: string): Promise<LocalTaskDetails> {
    return this.invoke("localTask.getDetails", { id: taskId });
  }

  /** Lists Local Tasks matching optional hub or workspace filters. */
  list(filters: LocalTaskFilters = {}): Promise<LocalTask[]> {
    return this.invoke("localTask.list", filters);
  }

  /** Lists Task Hub rows with daemon-resolved project display metadata. */
  listProjection(filters: LocalTaskFilters = {}, query = ""): Promise<LocalTaskListProjection> {
    return this.invoke("localTask.listProjection", { ...filters, ...(query ? { query } : {}) });
  }

  /** Searches Local Task title and description metadata. */
  search(query: string, filters: LocalTaskFilters = {}): Promise<LocalTaskSearchResult[]> {
    return this.invoke("localTask.search", { query, ...filters });
  }

  /** Lists globally suggested Local Task tags. */
  listTags(): Promise<string[]> {
    return this.invoke("localTask.listTags", {});
  }

  /** Lists daemon-owned global Local Task tag catalog entries. */
  listTagCatalog(): Promise<LocalTaskTagCatalogEntry[]> {
    return this.invoke("localTask.listTagCatalog", {});
  }

  /** Sets or clears a daemon-owned global Local Task tag catalog color. */
  updateTagColor(id: string, color: string | null): Promise<LocalTaskTagCatalogEntry> {
    return this.invoke("localTask.updateTagColor", { id, color });
  }

  /** Creates one daemon-owned Local Task catalog tag. */
  createTag(name: string): Promise<LocalTaskTagCatalogEntry> {
    return this.invoke("localTask.createTag", { name });
  }

  /** Renames one daemon-owned Local Task catalog tag by stable ID. */
  renameTag(id: string, name: string): Promise<LocalTaskTagRenameResult> {
    return this.invoke("localTask.renameTag", { id, name });
  }

  /** Deletes one daemon-owned Local Task catalog tag by stable ID. */
  async deleteTag(id: string): Promise<void> {
    await this.invoke("localTask.deleteTag", { id });
  }

  /** Updates mutable Local Task metadata. */
  update(taskId: string, input: UpdateLocalTaskInput): Promise<LocalTask> {
    return this.invoke("localTask.update", { id: taskId, ...mapTagIDsToRefs(input) });
  }

  /** Loads derived Task Context document paths. */
  getContext(taskId: string): Promise<LocalTaskContextDetails> {
    return this.invoke("localTask.getContextDetails", { id: taskId });
  }

  /** Creates one current task-to-workspace relationship. */
  linkWorkspace(taskId: string, workspaceId: string): Promise<LocalTaskWorkspaceLink> {
    return this.invoke("localTask.linkWorkspace", { taskId, workspaceId });
  }

  /** Completes one workspace relationship while preserving history. */
  async unlinkWorkspace(linkId: string): Promise<void> {
    await this.invoke("localTask.unlinkWorkspace", { linkId });
  }

  /** Updates one workspace link's lifecycle status. */
  updateLinkStatus(linkId: string, status: LocalTaskStatus): Promise<LocalTaskWorkspaceLink> {
    return this.invoke("localTask.updateWorkspaceLinkStatus", { linkId, status });
  }

  /** Lists all historical Local Task links for one workspace. */
  listWorkspaceLinks(workspaceId: string): Promise<LocalTaskWorkspaceLink[]> {
    return this.invoke("localTask.listWorkspaceLinks", { workspaceId });
  }

  /** Lists all historical workspace links for one Local Task. */
  listTaskLinks(taskId: string): Promise<LocalTaskWorkspaceLink[]> {
    return this.invoke("localTask.listTaskLinks", { id: taskId });
  }
}

export const localTaskClient = new DaemonLocalTaskClient(request);
