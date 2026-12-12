/** The computer came online, and only an offline one can be forgotten. */
export class NodeOnlineError extends Error {
  constructor() {
    super("This computer is online, so it cannot be forgotten");
    this.name = "NodeOnlineError";
  }
}
