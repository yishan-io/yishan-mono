import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { type MemoryTarget, memoryQueries, memoryTargetKey } from "../../queries/memoryQueries";
import { groupMemoryBatches } from "./memoryBatches";

type Props = { target: MemoryTarget };

/** The changes to one memory scope, by batch, newest first; each batch can be undone as a whole. */
export function MemoryHistoryList({ target }: Props) {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const { data, error } = useQuery(memoryQueries.history(scope, target));
  const undo = useMutation({
    networkMode: "always",
    mutationFn: (batchId: string) => daemonClient.call("memory.undo", { batchId }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: memoryTargetKey(scope, target) }),
  });
  const batches = groupMemoryBatches(data ?? []);

  return (
    <Stack spacing={1} sx={{ py: 1 }}>
      {error || undo.error ? <Alert severity="error">{getErrorMessage(error ?? undo.error)}</Alert> : null}
      {data && batches.length === 0 ? <EmptyListText>{t("settings.memory.history.empty")}</EmptyListText> : null}
      {batches.map((batch) => (
        <Stack
          key={batch.batchId}
          direction="row"
          spacing={1.5}
          sx={{ alignItems: "flex-start", py: 1, borderBottom: 1, borderColor: "divider" }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack sx={{ alignItems: "center" }} direction="row" spacing={1}>
              <Typography variant="caption" color="textSecondary">
                <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                  {t(`settings.memory.history.actors.${batch.actor}`, batch.actor)}
                </Box>
                {` · ${new Date(batch.at).toLocaleString()}`}
              </Typography>
            </Stack>
            {batch.changes.map((change) => (
              <Typography
                key={change.id}
                variant="body2"
                sx={{ mt: 0.5, textDecoration: change.undoneBy ? "line-through" : undefined }}
              >
                {t(`settings.memory.history.ops.${change.op}`, change.op)} · {change.slug}
              </Typography>
            ))}
          </Box>
          {batch.undoable ? (
            <Button size="small" disabled={undo.isPending} onClick={() => undo.mutate(batch.batchId)}>
              {batch.actor === "undo" ? t("settings.memory.history.redo") : t("settings.memory.history.undo")}
            </Button>
          ) : null}
        </Stack>
      ))}
    </Stack>
  );
}
