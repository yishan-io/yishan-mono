import { TextField } from "@mui/material";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { allowSandboxDomain } from "../../mutations/sandboxMutations";
import { toDomainEntry } from "./domainEntry";

type Props = {
  projectId: string | null;
  onClose: () => void;
};

/** Asks for a domain to allow. */
export function AddDomainDialog({ projectId, onClose }: Props) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const entry = toDomainEntry(input);
  const add = useMutation(
    { mutationFn: (domain: string) => allowSandboxDomain(projectId, domain), onSuccess: onClose },
    rendererQueryClient,
  );

  return (
    <FormDialog
      open
      title={t("settings.networkLimits.domains.add")}
      submitLabel={t("settings.networkLimits.domains.submit")}
      canSubmit={entry !== null}
      busy={add.isPending}
      error={add.error?.message}
      maxWidth="xs"
      onSubmit={() => {
        if (entry) add.mutate(entry);
      }}
      onClose={onClose}
    >
      <FormField label={t("settings.networkLimits.domains.field")} help={t("settings.networkLimits.domains.help")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            placeholder="*.example.com"
            value={input}
            onChange={({ target }) => setInput(target.value)}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
