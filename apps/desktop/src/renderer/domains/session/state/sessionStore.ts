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
};

type SessionStoreState = {
  /**
   * The optional cloud account: "unknown" until the daemon was asked, "expired" when the API
   * refused the token. Only the cloud features (relay, voice) need it; local data never does.
   */
  status: "unknown" | "signed-out" | "signed-in" | "expired";
  currentUser: SessionUser | null;
  /** The account's cloud organizations; voice usage counts against the first. */
  organizations: SessionOrganization[];
  daemonId?: string;

  setStatus: (status: SessionStoreState["status"]) => void;
  setAccount: (account: { currentUser: SessionUser | null; organizations: SessionOrganization[] }) => void;
  setDaemonId: (daemonId: string) => void;
  signOut: () => void;
  /** Forgets the account after the API refused its token; a new sign-in brings it back. */
  expire: () => void;
};

/** The cloud account and the daemon identity. Kept in memory: every start asks again. */
export const sessionStore = create<SessionStoreState>()(
  immer((set) => ({
    status: "unknown",
    currentUser: null,
    organizations: [],
    daemonId: undefined,
    setStatus: (status) => set({ status }),
    setAccount: ({ currentUser, organizations }) => set({ currentUser, organizations }),
    setDaemonId: (daemonId) => set({ daemonId }),
    signOut: () => set({ status: "signed-out", currentUser: null, organizations: [] }),
    expire: () => set({ status: "expired", currentUser: null, organizations: [] }),
  })),
);

/** The cloud organization voice input counts against, if the account has one. */
export function selectCloudOrganization(state: { organizations: SessionOrganization[] }) {
  return state.organizations[0];
}
