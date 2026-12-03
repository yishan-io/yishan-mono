import { type QueryScope, getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { LocalTaskRenameTagResult, Tag } from "@shared/contracts/generated/daemon";
import { localTaskKeys } from "../queries/localTaskQueries";

type TagCatalog = Tag[] | undefined;

export async function createLocalTaskTag(name: string): Promise<Tag> {
  const scope = getQueryScope();
  const tag = await daemonClient.call("localTask.createTag", { name });
  setTagCatalogData(scope, (catalog) => upsertTagCatalogEntry(catalog, tag));
  return tag;
}

/** Renames a tag; a name another tag has merges the two. */
export async function renameLocalTaskTag(input: { id: string; name: string }): Promise<LocalTaskRenameTagResult> {
  const scope = getQueryScope();
  const result = await daemonClient.call("localTask.renameTag", input);
  setTagCatalogData(scope, (catalog) => renameTagCatalogEntry(catalog, result.tag, result.removedTagId));
  await Promise.all([invalidateHubFilters(scope), invalidateTasks(scope)]);
  return result;
}

export async function deleteLocalTaskTag(id: string): Promise<void> {
  const scope = getQueryScope();
  await daemonClient.call("localTask.deleteTag", { id });
  setTagCatalogData(scope, (catalog) => removeTagCatalogEntry(catalog, id));
  await Promise.all([invalidateHubFilters(scope), invalidateTasks(scope)]);
}

export async function updateLocalTaskTagColor(input: { id: string; color: string | null }): Promise<void> {
  const scope = getQueryScope();
  const entry = await daemonClient.call("localTask.updateTagColor", input);
  setTagCatalogData(scope, (catalog) => upsertTagCatalogEntry(catalog, entry));
  // The write already succeeded; the refetch is best effort and keeps the entry if it fails.
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.tagCatalog(scope) });
}

function setTagCatalogData(scope: QueryScope, update: (catalog: TagCatalog) => TagCatalog): void {
  rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(scope), update);
}

/** Refetches every cached task, list and detail; the tag catalog is left as written. */
async function invalidateTasks(scope: QueryScope): Promise<void> {
  const tagCatalogKey = localTaskKeys.tagCatalog(scope);
  await rendererQueryClient.invalidateQueries({
    queryKey: localTaskKeys.all(scope),
    predicate: (query) => query.queryKey[2] !== tagCatalogKey[2],
  });
}

/** Reloads the saved hub filters after a tag merge or deletion; the daemon rewrites the stored tag IDs. */
async function invalidateHubFilters(scope: QueryScope): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.hubFilters(scope) });
}

/** Replaces the catalog entry with the same key, or appends it. */
function upsertTagCatalogEntry(catalog: TagCatalog, entry: Tag): Tag[] {
  const current = catalog ?? [];
  return current.some((tag) => tag.key === entry.key)
    ? current.map((tag) => (tag.key === entry.key ? entry : tag))
    : [...current, entry];
}

/** Applies a rename: the renamed tag replaces both its old entry and a merged-away one. */
function renameTagCatalogEntry(catalog: TagCatalog, renamedTag: Tag, removedTagId: string | undefined): Tag[] {
  const replacedTagId = removedTagId ?? renamedTag.id;
  const remaining = (catalog ?? []).filter((tag) => tag.id !== replacedTagId);
  return remaining.some((tag) => tag.id === renamedTag.id)
    ? remaining.map((tag) => (tag.id === renamedTag.id ? renamedTag : tag))
    : [...remaining, renamedTag];
}

function removeTagCatalogEntry(catalog: TagCatalog, tagId: string): TagCatalog {
  return catalog?.filter((tag) => tag.id !== tagId);
}
