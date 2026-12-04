import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type SettingsSearchResult, normalizeSettingsSearchQuery, rankSettingsSearchResult } from "./settingsSearch";
import { SETTINGS_SEARCH_CATALOG } from "./settingsSearchCatalog";

/** Settings entries that match the query, best match first; null when the query is empty. */
export function useSettingsSearch(searchQuery: string): SettingsSearchResult[] | null {
  const { t } = useTranslation();
  const normalizedSearchQuery = useMemo(() => normalizeSettingsSearchQuery(searchQuery), [searchQuery]);

  return useMemo(() => {
    if (!normalizedSearchQuery) {
      return null;
    }

    return SETTINGS_SEARCH_CATALOG.map<SettingsSearchResult | null>((item) => {
      const label = t(item.labelKey);
      const searchableText = [label, ...item.keywordKeys.map((keywordKey) => t(keywordKey))].join(" ");
      const rank = rankSettingsSearchResult(searchableText, normalizedSearchQuery);
      if (!Number.isFinite(rank)) {
        return null;
      }
      return {
        id: item.id,
        tab: item.tab,
        icon: item.icon,
        label,
        sectionLabel: t(item.sectionLabelKey),
        focusItemId: item.focusItemId,
        rank,
      };
    })
      .filter((result): result is SettingsSearchResult => result !== null)
      .sort((left, right) => left.rank - right.rank);
  }, [normalizedSearchQuery, t]);
}
