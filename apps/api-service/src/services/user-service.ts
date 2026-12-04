import { newId } from "@/lib/id";
import type { OrganizationService } from "@/services/organization-service";
import type { Stores } from "@/store";
import type { UserRecord } from "@/store/types";
import type { OAuthProfile } from "@/types";

export type UserView = Pick<UserRecord, "id" | "email" | "name" | "avatarUrl">;

function toView(user: UserRecord): UserView {
  return { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl };
}

export class UserService {
  private organizationService: OrganizationService | null = null;

  constructor(private readonly stores: Stores) {}

  /** Set after construction: OrganizationService also depends on UserService. */
  setOrganizationService(organizationService: OrganizationService): void {
    this.organizationService = organizationService;
  }

  async getById(userId: string): Promise<UserView | null> {
    const user = await this.stores.users.get(userId);
    return user ? toView(user) : null;
  }

  /**
   * Finds the user by OAuth account, then by email (keeps the id of a user
   * who first signed in with another provider), else creates one. Then links
   * both indexes, refreshes name/avatar and makes sure a default org exists.
   * Every step is idempotent, so a retried login converges.
   */
  async resolveUserIdForOAuthProfile(profile: OAuthProfile): Promise<string> {
    const { users, identities } = this.stores;
    const userId =
      (await identities.getUserIdByOAuth(profile.provider, profile.providerUserId)) ??
      (await identities.getUserIdByEmail(profile.email)) ??
      newId();

    const now = new Date().toISOString();
    const { created } = await users.createIfAbsent({
      id: userId,
      email: profile.email,
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      createdAt: now,
      updatedAt: now,
    });
    if (!created) {
      await users.update(userId, (user) =>
        user.name === profile.name && user.avatarUrl === profile.avatarUrl
          ? undefined
          : { ...user, name: profile.name, avatarUrl: profile.avatarUrl, updatedAt: now },
      );
    }

    // The primary object is written first; the indexes are hints (plan §5.1).
    const linkedUserId = await identities.linkOAuthIfAbsent(profile.provider, profile.providerUserId, userId);
    await identities.linkEmailIfAbsent(profile.email, linkedUserId);

    await this.organizationService?.ensureDefaultOrganization(linkedUserId);
    return linkedUserId;
  }
}
