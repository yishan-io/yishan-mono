import type { Context } from "hono";

import type { AppServices } from "@/services";
import type { SessionUser } from "@/services/auth-service";
import type { OrganizationMemberRole } from "@/store/types";
import type { OAuthProvider, ServiceConfig } from "@/types";

export type AppEnv = {
  Bindings: {
    /** R2 bucket for the object store (src/store). */
    DATA?: R2Bucket;
  };
  Variables: {
    config: ServiceConfig;
    services: AppServices;
    oauthProvider: OAuthProvider;
    sessionUser: SessionUser;
    organizationId: string;
    organizationRole: OrganizationMemberRole;
  };
};

export type AppContext = Context<AppEnv>;
