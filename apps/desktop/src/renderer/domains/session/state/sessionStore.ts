import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export type SessionOrganization = {
  id: string;
  name: string;
  plan?: "free" | "pro" | "premium";
  members?: Array<{ userId: string; role: string }>;
  voiceUsage?: {
    quotaMinutes: number;
    usedSeconds: number;
    remainingSeconds: number;
  };
};

type SessionStoreState = {
  /** "unknown" until the daemon was asked. The user and organizations follow once signed in. */
  status: "unknown" | "signed-out" | "signed-in";
  currentUser: SessionUser | null;
  organizations: SessionOrganization[];
  selectedOrganizationId?: string;
  daemonId?: string;

  setStatus: (status: SessionStoreState["status"]) => void;
  /** Takes the signed-in user and their organizations, and selects the first one. */
  setAccount: (account: { currentUser: SessionUser | null; organizations: SessionOrganization[] }) => void;
  setOrganizationVoiceUsage: (
    organizationId: string,
    voiceUsage: NonNullable<SessionOrganization["voiceUsage"]>,
  ) => void;
  setDaemonId: (daemonId: string) => void;
  signOut: () => void;
};

/** Who is signed in, in which organization, on which daemon. Kept in memory: every start asks again. */
export const sessionStore = create<SessionStoreState>()(
  immer((set) => ({
    status: "unknown",
    currentUser: null,
    organizations: [],
    selectedOrganizationId: undefined,
    daemonId: undefined,
    setStatus: (status) => set({ status }),
    setAccount: ({ currentUser, organizations }) => {
      set({ currentUser, organizations, selectedOrganizationId: organizations[0]?.id });
    },
    setOrganizationVoiceUsage: (organizationId, voiceUsage) => {
      set((state) => {
        const organization = state.organizations.find(({ id }) => id === organizationId);
        if (organization) organization.voiceUsage = voiceUsage;
      });
    },
    setDaemonId: (daemonId) => set({ daemonId }),
    signOut: () => {
      set({ status: "signed-out", currentUser: null, organizations: [], selectedOrganizationId: undefined });
    },
  })),
);
