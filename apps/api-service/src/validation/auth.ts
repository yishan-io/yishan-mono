import { nonEmptyStringSchema } from "@/validation/common";
import { z } from "zod";

/** RFC 7636 code verifier: 43–128 unreserved characters. */
const PKCE_CODE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

export const oauthStartQuerySchema = z.object({
  mode: z.enum(["token", "cli", "mobile"]).optional(),
  redirect_uri: z.string().optional(),
  state: z.string().optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
});

export const refreshTokenBodySchema = z.object({
  refreshToken: nonEmptyStringSchema,
});

export const revokeTokenBodySchema = z.object({
  refreshToken: nonEmptyStringSchema,
});

export const mobileTokenBodySchema = z.object({
  code: nonEmptyStringSchema,
  codeVerifier: z.string().regex(PKCE_CODE_VERIFIER_PATTERN),
  redirectUri: nonEmptyStringSchema,
});

export type OAuthStartQueryInput = z.infer<typeof oauthStartQuerySchema>;
export type RefreshTokenBodyInput = z.infer<typeof refreshTokenBodySchema>;
export type RevokeTokenBodyInput = z.infer<typeof revokeTokenBodySchema>;
export type MobileTokenBodyInput = z.infer<typeof mobileTokenBodySchema>;
