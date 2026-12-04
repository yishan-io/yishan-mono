import { getProviderName } from "@renderer/domains/model";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { removeProvider } from "../../mutations/providerMutations";
import type { ProviderCredential } from "../../queries/providerQueries";

type Props = {
  provider: ProviderCredential;
  onClose: () => void;
  onRemoved: () => void;
};

/** Confirms and removes one model provider. */
export function RemoveProviderDialog({ provider, onClose, onRemoved }: Props) {
  const { t } = useTranslation();
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setIsRemoving(true);
    setError(null);
    try {
      await removeProvider(provider.provider);
      onRemoved();
    } catch (removeError) {
      setError(getErrorMessage(removeError));
      setIsRemoving(false);
    }
  };

  return (
    <ConfirmDialog
      open
      title={t("settings.providers.removeDialog.title")}
      description={t("settings.providers.removeDialog.description", {
        provider: getProviderName(provider.provider),
      })}
      error={error}
      confirmLabel={t("settings.providers.removeDialog.confirm")}
      confirmColor="error"
      busy={isRemoving}
      onCancel={onClose}
      onConfirm={() => void remove()}
    />
  );
}
