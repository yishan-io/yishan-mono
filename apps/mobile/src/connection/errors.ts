/** A daemon call was made while no computer is chosen. */
export class NoNodeChosenError extends Error {
  constructor() {
    super("No computer is chosen");
    this.name = "NoNodeChosenError";
  }
}
