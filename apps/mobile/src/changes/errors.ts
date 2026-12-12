/** The computer's daemon is too old to show one commit's diff on the phone (it refuses the read as forbidden). */
export class CommitDiffUnavailableError extends Error {
  constructor() {
    super("The computer's Yishan does not share commit diffs with the phone yet");
    this.name = "CommitDiffUnavailableError";
  }
}
