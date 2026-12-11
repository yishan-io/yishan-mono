/** The computer's daemon is too old to show its tasks on the phone (it refuses the read as forbidden). */
export class TasksUnavailableError extends Error {
  constructor() {
    super("The computer's Yishan does not share tasks with the phone yet");
    this.name = "TasksUnavailableError";
  }
}
