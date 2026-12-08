import { create } from "zustand";

/** Where the app is with sign-in. `expired` means the refresh token ran out: sign in again. */
export type AuthStatus = "loading" | "signedOut" | "signedIn" | "expired";

type AuthState = {
  status: AuthStatus;
  setStatus: (status: AuthStatus) => void;
};

/** Sign-in status of the app (client state; the tokens live in secure storage). */
export const useAuthStore = create<AuthState>((set) => ({
  status: "loading",
  setStatus: (status) => set({ status }),
}));
