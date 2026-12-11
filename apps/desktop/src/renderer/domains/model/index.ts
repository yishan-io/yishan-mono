/** Model Domain public API: the models the user can choose from, the providers they come from, and how to pick one. */
export { ModelLabel } from "./features/select-model/ModelLabel";
export { ModelSelect } from "./features/select-model/ModelSelect";
export { splitModelId, toModelOption } from "./features/select-model/modelOption";
export { useModels } from "./hooks/useModels";
export { type ModelAgent, modelKeys } from "./queries/modelQueries";
export { CLI_STATUS_TIMEOUT_MS, cliToolKeys, cliToolQueries } from "./queries/cliToolQueries";
export { useClaudeCodeInstalled } from "./hooks/useClaudeCodeInstalled";
export { PROVIDER_CATALOG, getProvider, getProviderName } from "./providers/providerCatalog";
