/** Local Task Domain public API. */


export { TaskTagsSettingsView } from "./features/tags/TagsSettingsView";
export { TaskHubView } from "./features/task-hub/TaskHubView";
export { useLocalTask } from "./hooks/useLocalTaskDetail";
export { useProgressingLocalTaskCount } from "./hooks/useProgressingLocalTaskCount";

export { tasksRightPanel } from "./rightPanel";
export { startLocalTaskEventHandlers } from "./subscriptions/localTaskEventHandlers";
export { startProgressingCountSync } from "./subscriptions/progressingCountSync";
