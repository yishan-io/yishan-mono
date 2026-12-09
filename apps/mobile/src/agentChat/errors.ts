/** The computer's Yishan is too old to let the phone change the thinking level (it allows it from the next release). */
export class ThinkingLevelUnavailableError extends Error {
  constructor() {
    super("Update Yishan on the computer to change the thinking level from the phone.");
    this.name = "ThinkingLevelUnavailableError";
  }
}
