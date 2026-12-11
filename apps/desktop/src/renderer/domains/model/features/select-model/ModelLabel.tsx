import { Box, Typography } from "@mui/material";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { useModels } from "../../hooks/useModels";
import type { ModelAgent } from "../../queries/modelQueries";
import { toModelOption } from "./modelOption";

type Props = {
  modelId: string;
  /** Whose model it is; the Yishan agent's by default. */
  agent?: ModelAgent;
};

/** A model's provider icon followed by its name, as the picker shows it. A model that is not listed goes by its id. */
export function ModelLabel({ modelId, agent }: Props) {
  const { models } = useModels(agent);
  const { providerId, providerName, name, isCustomProvider } = toModelOption(
    models.find((model) => model.id === modelId) ?? { id: modelId, name: modelId },
  );

  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0, maxWidth: "100%" }}>
      <ProviderMark providerId={providerId} isCustom={isCustomProvider} size={16} />
      <Typography variant="body2" component="span" noWrap>
        {`${providerName}/${name}`}
      </Typography>
    </Box>
  );
}
