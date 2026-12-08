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
};
