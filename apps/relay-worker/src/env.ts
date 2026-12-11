import type { NodeSession } from "./nodeSession";
import type { UserNodes } from "./userNodes";

/** Bindings and settings of the relay Worker (wrangler.toml, secrets). */
export type RelayEnv = {
  NODE_SESSION: DurableObjectNamespace<NodeSession>;
  USER_NODES: DurableObjectNamespace<UserNodes>;
  /** Same secret, issuer and audience as api-service, which signs the access tokens. */
  JWT_ACCESS_SECRET: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  /** Secret the webhook signing secrets are derived from (hookSignature.ts). Rotating it revokes every hook. */
  HOOK_KEY: string;
  /** Webhook events per node and period that the relay forwards. */
  HOOK_RATE_LIMITER: RateLimit;
  /** Overrides how long the relay waits for a daemon's event ack (ms); tests only. */
  EVENT_ACK_TIMEOUT_MS?: string;
};
