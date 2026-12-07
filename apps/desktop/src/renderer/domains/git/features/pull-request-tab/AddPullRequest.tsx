import { TextField } from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { watchPullRequest } from "../../mutations/pullRequestMutations";

/** A field to track a pull request by URL, owner/name#number or number; Enter adds it. */
export function AddPullRequest({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const [reference, setReference] = useState("");
  const { mutate, isPending, error, reset } = useMutation({
    networkMode: "always",
    mutationFn: (value: string) => watchPullRequest({ workspaceId, reference: value }),
    onSuccess: () => setReference(""),
  });

  return (
    <TextField
      fullWidth
      size="small"
      value={reference}
      disabled={isPending}
      placeholder={t("workspace.pr.track.placeholder")}
      slotProps={{ htmlInput: { "aria-label": t("workspace.pr.track.label") } }}
      error={Boolean(error)}
      helperText={error?.message}
      onChange={(event) => {
        setReference(event.target.value);
        if (error) reset();
      }}
      onKeyDown={(event) => {
        const value = reference.trim();
        if (event.key === "Enter" && value) mutate(value);
      }}
    />
  );
}
