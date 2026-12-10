export type OAuthProvider = "google" | "github";

export type OAuthProfile = {
  provider: OAuthProvider;
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
};

export type ServiceConfig = {
  appBaseUrl: string;
  landingBaseUrl: string;
  sessionSecret: string;
  sessionTtlDays: number;
  jwtAccessSecret: string;
  jwtAccessTtlSeconds: number;
  refreshTokenTtlDays: number;
  jwtIssuer: string;
  jwtAudience: string;
  cookieDomain?: string;
  googleClientId: string;
  googleClientSecret: string;
  githubClientId: string;
  githubClientSecret: string;
  resendApiKey: string;
  resendFromEmail: string;
  openrouterApiKey: string;
  /** Expo access token, needed only when Expo push security is turned on for the project. */
  expoAccessToken?: string;
};
