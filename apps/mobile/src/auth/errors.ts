/** The refresh token is missing, expired or revoked: the user has to sign in again. */
export class SessionExpiredError extends Error {
  constructor() {
    super("Your sign-in has expired. Sign in again.");
    this.name = "SessionExpiredError";
  }
}

/** The sign-in browser flow did not end with a usable code. */
export class SignInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignInError";
  }
}

/** api-service answered with an unexpected status. */
export class AuthApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}
