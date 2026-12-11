/** The computer's daemon is too old to show its automations on the phone (it refuses the call as forbidden). */
export class AutomationsUnavailableError extends Error {
  constructor() {
    super("The computer's Yishan does not share automations with the phone yet");
    this.name = "AutomationsUnavailableError";
  }
}
