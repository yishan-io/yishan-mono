import { app } from "@/app";
import { D1SqlDatabase } from "@/store";
import { SqlAuthTokenStore } from "@/store/sql/auth-token-store";

type WorkerEnv = { DB?: D1Database };

export default {
  fetch: app.fetch,
  /** Daily: delete expired sessions and refresh tokens (they are already rejected on read). */
  async scheduled(_event: ScheduledEvent, env: WorkerEnv, ctx: ExecutionContext) {
    if (env.DB) {
      ctx.waitUntil(new SqlAuthTokenStore(new D1SqlDatabase(env.DB)).deleteExpired());
    }
  },
};
