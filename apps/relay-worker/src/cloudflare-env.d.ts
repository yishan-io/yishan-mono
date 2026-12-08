import type { RelayEnv } from "./env";

declare global {
  namespace Cloudflare {
    /** Bindings seen by `cloudflare:workers` and `cloudflare:test` in tests. */
    interface Env extends RelayEnv {}
  }
}
