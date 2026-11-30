import type {
  AgentModelList,
  CustomizeAgentCreateParams,
  CustomizeAgentNameParams,
  CustomizeAgentUpdateParams,
  CustomizeExtensionSourceParams,
  PiActiveSessionSummary as DaemonPiActiveSessionSummary,
  PiExtensionInfo as DaemonPiExtensionInfo,
  PiGetSessionFileResult as DaemonPiGetSessionFileResult,
  PiProviderListResult as DaemonPiProviderListResult,
  PiSessionSummary as DaemonPiSessionSummary,
  SkillDetail as DaemonSkillDetail,
  SkillInfo as DaemonSkillInfo,
  Entry,
  MemoryConfigResult,
  MemoryUpdateConfigParams,
  ModelInfo,
  PiAgentDetail,
  PiAgentInfo,
  PiAgentsListResult,
  PiExtensionsListResult,
  PiGetSessionFileParams,
  PiListSessionsParams,
  SkillListResult,
} from "@shared/contracts/generated/daemon";

/** Skill source identifiers are owned by the daemon. */
export type SkillSourceKind = DaemonSkillInfo["sourceKind"];
/** One skill discovered by the daemon. */
export type SkillInfo = DaemonSkillInfo;
/** A skill and its files. */
export type SkillDetail = DaemonSkillDetail;
/** The skill-list envelope. */
export type SkillListResponse = SkillListResult;
/** One managed Pi extension. */
export type PiExtensionInfo = DaemonPiExtensionInfo;
/** The extension-list envelope. */
export type PiExtensionListResponse = PiExtensionsListResult;
/** An extension's source identity. */
export type PiExtensionMutationInput = CustomizeExtensionSourceParams;
/** Agent definition metadata; tools is always an array on the wire. */
export type AgentDefinitionInfo = PiAgentInfo;
/** The agent-definition list envelope. */
export type AgentDefinitionListResponse = PiAgentsListResult;
/** A definition and its source content. */
export type AgentDefinitionDetail = PiAgentDetail;
/** Fields accepted when creating an agent definition. */
export type AgentDefinitionCreateInput = CustomizeAgentCreateParams;
/** Fields accepted when updating an agent definition. */
export type AgentDefinitionUpdateInput = CustomizeAgentUpdateParams;
/** One agent definition's identity. */
export type AgentDefinitionNameInput = CustomizeAgentNameParams;
/** Editable memory summarizer fields accepted by the daemon. */
export type MemoryUpdateConfigInput = MemoryUpdateConfigParams;
/** The editable subset used by the memory settings form. */
export type MemoryConfig = Pick<MemoryConfigResult, "enabled" | "model">;
/** Directory used to locate session history. */
export type PiListSessionsInput = PiListSessionsParams;
/** A session transcript lookup. */
export type PiGetSessionFileInput = PiGetSessionFileParams;
/** A transcript path, empty when absent. */
export type PiGetSessionFileResult = DaemonPiGetSessionFileResult;
/** The optional empty input accepted by the local active-session adapter. */
export type PiListActiveSessionsInput = Record<string, never>;
/** One historical Pi session. */
export type PiSessionSummary = DaemonPiSessionSummary;
/** One live session with its daemon and renderer identities. */
export type PiActiveSessionSummary = DaemonPiActiveSessionSummary;
/** One model from the daemon-owned model catalog. */
export type AgentModelInfo = ModelInfo;
/** One agent's model catalog, including cache metadata. */
export type AgentModelsResult = AgentModelList;
/** Provider metadata, never credential values. */
export type PiProviderStatus = Entry;
/** The provider metadata envelope. */
export type PiProviderListResult = DaemonPiProviderListResult;
