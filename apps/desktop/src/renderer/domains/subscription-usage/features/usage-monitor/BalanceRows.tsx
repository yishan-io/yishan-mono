import { Box, Typography } from "@mui/material";
import type { SubscriptionUsageBalance } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { formatCurrencyBalance } from "./usagePresentation";

type Props = {
  balance: SubscriptionUsageBalance;
};

/** A pay-as-you-go account's balance: the total per currency, what of it was granted or topped up, no bar. */
export function BalanceRows({ balance }: Props) {
  const { t, i18n } = useTranslation();

  return (
    <>
      {balance.currencies.length === 0 ? (
        <Typography variant="body2" color="textSecondary">
          {t("subscriptionUsage.balance.none")}
        </Typography>
      ) : null}
      {balance.currencies.map((currency) => {
        const amounts = formatCurrencyBalance(currency, i18n.language);
        return (
          <Box key={currency.currency} sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
              <Typography variant="body2">{t("subscriptionUsage.balance.total")}</Typography>
              <Typography variant="body2" sx={{ color: balance.available ? "inherit" : "error.main" }}>
                {amounts.total}
              </Typography>
            </Box>
            <Typography variant="caption" color="textSecondary">
              {t("subscriptionUsage.balance.detail", { granted: amounts.granted, toppedUp: amounts.toppedUp })}
            </Typography>
          </Box>
        );
      })}
      {balance.available ? null : (
        <Typography variant="caption" sx={{ color: "error.main" }}>
          {t("subscriptionUsage.balance.unavailable")}
        </Typography>
      )}
    </>
  );
}
