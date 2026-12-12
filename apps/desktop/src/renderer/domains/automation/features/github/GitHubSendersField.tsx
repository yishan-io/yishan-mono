import { FormField } from "@renderer/ui/common/FormField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useGitHubSendersQuery, useSetGitHubSenders } from "../../hooks/useGitHubHooks";
import { ValuesInput } from "../values/ValuesInput";

const KEY = "settings.eventSources.github.senders";

/** The GitHub users whose events may start automations. A change is saved at once. */
export function GitHubSendersField() {
  const { t } = useTranslation();
  const query = useGitHubSendersQuery(true);
  const setSenders = useSetGitHubSenders();
  const logins = query.data?.logins ?? [];
  const error = setSenders.error ?? query.error;

  return (
    <FormField label={t(`${KEY}.label`)} help={t(`${KEY}.help`)} error={error ? getErrorMessage(error) : null}>
      {({ id }) => (
        <ValuesInput
          id={id}
          isRequired
          value={setSenders.isPending ? setSenders.variables : logins}
          disabled={!query.data || setSenders.isPending}
          // Someone must be allowed, so the last user stays, also on Backspace.
          onChange={(next) => {
            if (next.length > 0) setSenders.mutate(next);
          }}
        />
      )}
    </FormField>
  );
}
