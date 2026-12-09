import { AuthService } from "@/services/auth-service";
import { OrganizationService } from "@/services/organization-service";
import { PushService } from "@/services/push-service";
import { UserService } from "@/services/user-service";
import { VoiceTranscriptionService } from "@/services/voice-transcription-service";
import type { SqlStores } from "@/store";
import type { ServiceConfig } from "@/types";

export type AppServices = {
  user: UserService;
  auth: AuthService;
  organization: OrganizationService;
  voiceTranscription: VoiceTranscriptionService;
  push: PushService;
};

export function createServices(deps: { stores: SqlStores; config: ServiceConfig }): AppServices {
  const user = new UserService(deps.stores);
  const organization = new OrganizationService(deps.stores);
  // Login makes sure every user has a default organization.
  user.setOrganizationService(organization);

  return {
    user,
    auth: new AuthService(deps.stores, deps.config, user),
    organization,
    voiceTranscription: new VoiceTranscriptionService(deps.stores, deps.config, organization),
    push: new PushService(deps.stores, deps.config),
  };
}
