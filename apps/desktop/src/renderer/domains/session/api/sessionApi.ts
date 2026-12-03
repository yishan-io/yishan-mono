import type { SupportedLanguageCode } from "@renderer/i18n";
import { requestJson } from "@renderer/transport/rest/client";

export type CurrentUserRecord = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  languagePreference?: SupportedLanguageCode;
};

export async function updateLanguagePreference(
  languagePreference: SupportedLanguageCode,
): Promise<SupportedLanguageCode> {
  const response = await requestJson<{ languagePreference: SupportedLanguageCode }>("/language-preference", {
    method: "PUT",
    body: { languagePreference },
  });
  return response.languagePreference;
}

/** Loads current authenticated user profile from remote API. */
export async function getCurrentUser(): Promise<CurrentUserRecord> {
  const response = await requestJson<{ user: CurrentUserRecord }>("/me");
  return response.user;
}
