/** The API tokens the app keeps for the signed-in user. */
export type StoredTokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

/** The signed-in user, as `GET /me` returns it. */
export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null;
}

function isNonEmptyString(input: unknown): input is string {
  return typeof input === "string" && input.length > 0;
}

/** Returns the tokens from an api-service token response or a stored copy, or null when the shape is wrong. */
export function parseStoredTokens(input: unknown): StoredTokens | null {
  if (!isRecord(input)) {
    return null;
  }
  const { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt } = input;
  if (
    !isNonEmptyString(accessToken) ||
    !isNonEmptyString(accessTokenExpiresAt) ||
    !isNonEmptyString(refreshToken) ||
    !isNonEmptyString(refreshTokenExpiresAt)
  ) {
    return null;
  }
  return { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt };
}

/** Returns the user from a `GET /me` response (`{ user }`), or null when the shape is wrong. */
export function parseCurrentUser(input: unknown): CurrentUser | null {
  if (!isRecord(input) || !isRecord(input.user)) {
    return null;
  }
  const { id, email, name, avatarUrl } = input.user;
  if (!isNonEmptyString(id) || typeof email !== "string") {
    return null;
  }
  return {
    id,
    email,
    name: typeof name === "string" ? name : null,
    avatarUrl: typeof avatarUrl === "string" ? avatarUrl : null,
  };
}
