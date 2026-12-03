import { i18n } from "@renderer/i18n";
import { useLayoutEffect } from "react";
import { languagePreference } from "../queries/languagePreference";
import { useDisplayPreference } from "./usePreference";

/** Shows the app in the language the user picked. */
export function useAppLanguage() {
  const { language } = useDisplayPreference(languagePreference);

  useLayoutEffect(() => {
    void i18n.changeLanguage(language);
  }, [language]);
}
