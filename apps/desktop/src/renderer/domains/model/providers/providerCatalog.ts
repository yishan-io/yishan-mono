/**
 * The providers Pi supports, as of pi 0.83.0 (its env-api-keys envMap and docs
 * provider table): names, credential env vars and auth modes. Icons live in
 * `ui/agent/piProviderVisuals`. The pinned ids in the test guard against
 * drift; bump both when Pi updates.
 */
export type Provider = {
  id: string;
  name: string;
  envVar?: string;
  authMode: "api_key" | "oauth" | "both";
  /** A paid subscription can be used to sign in (ChatGPT, Copilot, Pro, Grok). */
  hasSubscription?: boolean;
  /** Extra env vars Pi reads from the stored credential. */
  envVars?: string[];
};

/** Sorted by name, as pickers list them. */
export const PROVIDER_CATALOG: Provider[] = [
  {
    id: "amazon-bedrock",
    name: "Amazon Bedrock",
    envVar: "AWS_BEARER_TOKEN_BEDROCK",
    authMode: "api_key",
    envVars: ["AWS_PROFILE"],
  },
  {
    id: "ant-ling",
    name: "Ant Ling",
    envVar: "ANT_LING_API_KEY",
    authMode: "api_key",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    envVar: "ANTHROPIC_API_KEY",
    authMode: "both",
    hasSubscription: true,
  },
  {
    id: "azure-openai-responses",
    name: "Azure OpenAI Responses",
    envVar: "AZURE_OPENAI_API_KEY",
    authMode: "api_key",
    envVars: ["AZURE_OPENAI_BASE_URL", "AZURE_OPENAI_RESOURCE_NAME"],
  },
  {
    id: "cerebras",
    name: "Cerebras",
    envVar: "CEREBRAS_API_KEY",
    authMode: "api_key",
  },
  {
    id: "cloudflare-ai-gateway",
    name: "Cloudflare AI Gateway",
    envVar: "CLOUDFLARE_API_KEY",
    authMode: "api_key",
    envVars: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_GATEWAY_ID"],
  },
  {
    id: "cloudflare-workers-ai",
    name: "Cloudflare Workers AI",
    envVar: "CLOUDFLARE_API_KEY",
    authMode: "api_key",
    envVars: ["CLOUDFLARE_ACCOUNT_ID"],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    envVar: "DEEPSEEK_API_KEY",
    authMode: "api_key",
  },
  {
    id: "fireworks",
    name: "Fireworks",
    envVar: "FIREWORKS_API_KEY",
    authMode: "api_key",
  },
  {
    id: "github-copilot",
    name: "GitHub Copilot",
    envVar: "COPILOT_GITHUB_TOKEN",
    authMode: "both",
    hasSubscription: true,
  },
  {
    id: "google",
    name: "Google Gemini",
    envVar: "GEMINI_API_KEY",
    authMode: "api_key",
  },
  {
    id: "google-vertex",
    name: "Google Vertex AI",
    envVar: "GOOGLE_CLOUD_API_KEY",
    authMode: "api_key",
    envVars: ["GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION"],
  },
  {
    id: "groq",
    name: "Groq",
    envVar: "GROQ_API_KEY",
    authMode: "api_key",
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    envVar: "HF_TOKEN",
    authMode: "api_key",
  },
  {
    id: "kimi-coding",
    name: "Kimi For Coding",
    envVar: "KIMI_API_KEY",
    authMode: "api_key",
  },
  {
    id: "minimax",
    name: "MiniMax",
    envVar: "MINIMAX_API_KEY",
    authMode: "api_key",
  },
  {
    id: "minimax-cn",
    name: "MiniMax (China)",
    envVar: "MINIMAX_CN_API_KEY",
    authMode: "api_key",
  },
  {
    id: "mistral",
    name: "Mistral",
    envVar: "MISTRAL_API_KEY",
    authMode: "api_key",
  },
  {
    id: "moonshotai",
    name: "Moonshot AI",
    envVar: "MOONSHOT_API_KEY",
    authMode: "api_key",
  },
  {
    id: "moonshotai-cn",
    name: "Moonshot AI (China)",
    envVar: "MOONSHOT_API_KEY",
    authMode: "api_key",
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    envVar: "NVIDIA_API_KEY",
    authMode: "api_key",
  },
  {
    id: "openai",
    name: "OpenAI",
    envVar: "OPENAI_API_KEY",
    authMode: "api_key",
  },
  {
    id: "openai-codex",
    name: "OpenAI Codex",
    authMode: "oauth",
    hasSubscription: true,
  },
  {
    id: "opencode-go",
    name: "OpenCode Go",
    envVar: "OPENCODE_API_KEY",
    authMode: "api_key",
  },
  {
    id: "opencode",
    name: "OpenCode Zen",
    envVar: "OPENCODE_API_KEY",
    authMode: "api_key",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    envVar: "OPENROUTER_API_KEY",
    authMode: "both",
  },
  {
    id: "qwen-token-plan",
    name: "Qwen Token Plan",
    envVar: "QWEN_TOKEN_PLAN_API_KEY",
    authMode: "api_key",
  },
  {
    id: "qwen-token-plan-cn",
    name: "Qwen Token Plan (China)",
    envVar: "QWEN_TOKEN_PLAN_CN_API_KEY",
    authMode: "api_key",
  },
  {
    id: "radius",
    name: "Radius",
    envVar: "RADIUS_API_KEY",
    authMode: "both",
  },
  {
    id: "together",
    name: "Together AI",
    envVar: "TOGETHER_API_KEY",
    authMode: "api_key",
  },
  {
    id: "vercel-ai-gateway",
    name: "Vercel AI Gateway",
    envVar: "AI_GATEWAY_API_KEY",
    authMode: "api_key",
  },
  {
    id: "xai",
    name: "xAI",
    envVar: "XAI_API_KEY",
    authMode: "both",
    hasSubscription: true,
  },
  {
    id: "xiaomi",
    name: "Xiaomi MiMo",
    envVar: "XIAOMI_API_KEY",
    authMode: "api_key",
  },
  {
    id: "xiaomi-token-plan-ams",
    name: "Xiaomi MiMo Token Plan (Amsterdam)",
    envVar: "XIAOMI_TOKEN_PLAN_AMS_API_KEY",
    authMode: "api_key",
  },
  {
    id: "xiaomi-token-plan-cn",
    name: "Xiaomi MiMo Token Plan (China)",
    envVar: "XIAOMI_TOKEN_PLAN_CN_API_KEY",
    authMode: "api_key",
  },
  {
    id: "xiaomi-token-plan-sgp",
    name: "Xiaomi MiMo Token Plan (Singapore)",
    envVar: "XIAOMI_TOKEN_PLAN_SGP_API_KEY",
    authMode: "api_key",
  },
  {
    id: "zai-coding-cn",
    name: "ZAI Coding Plan (China)",
    envVar: "ZAI_CODING_CN_API_KEY",
    authMode: "api_key",
  },
  {
    id: "zai",
    name: "ZAI Coding Plan (Global)",
    envVar: "ZAI_API_KEY",
    authMode: "api_key",
  },
];

const PROVIDER_BY_ID = new Map(PROVIDER_CATALOG.map((provider) => [provider.id, provider]));

export function getProvider(providerId: string): Provider | undefined {
  return PROVIDER_BY_ID.get(providerId);
}

/** The provider's display name; an unknown provider goes by its id. */
export function getProviderName(providerId: string): string {
  return getProvider(providerId)?.name ?? providerId;
}
