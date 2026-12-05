import { useLocalTask } from "@renderer/domains/local-task";
import { TaskToolCard } from "@renderer/ui/agent/tool-cards/TaskToolCard";
import { parseTaskCall } from "./task";

type Props = {
  toolName: string;
  args: Readonly<Record<string, unknown>>;
  action?: string;
  output: string;
  isError: boolean;
};

/** A task_* call; a call on one task shows its short id and the task's title. */
export function TaskToolCall({ toolName, args, ...rest }: Props) {
  const { taskId, label, ...call } = parseTaskCall(toolName, args);
  const title = useLocalTask(taskId).data?.title;
  return <TaskToolCard {...call} label={title ? `${label} · ${title}` : label} {...rest} />;
}
