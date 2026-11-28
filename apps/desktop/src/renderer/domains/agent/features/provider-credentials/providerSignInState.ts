import type { AgentLoginEvent } from "../../daemon/daemonAgentLoginTypes";

/** A prompt a sign-in is waiting on. */
export type SignInPrompt = Extract<AgentLoginEvent, { type: "prompt" }>;

/** What the sign-in panel shows. */
export type SignInState = {
  status: "idle" | "starting" | "running" | "done" | "failed";
  authUrl?: string;
  instructions?: string;
  deviceCode?: { userCode: string; verificationUri: string };
  progress?: string;
  info?: string;
  /** Prompts waiting for an answer, oldest first. */
  prompts: SignInPrompt[];
  failure?: { reason: "cancelled" | "timeout" | "failed" | "start"; message?: string };
};

export const INITIAL_SIGN_IN_STATE: SignInState = { status: "idle", prompts: [] };

/** Applies one sign-in event. Events after the sign-in ended are ignored. */
export function reduceSignIn(state: SignInState, event: AgentLoginEvent): SignInState {
  if (state.status === "done" || state.status === "failed") return state;
  const running: SignInState = { ...state, status: "running" };
  switch (event.type) {
    case "auth_url":
      return { ...running, authUrl: event.url, instructions: event.instructions };
    case "device_code":
      return { ...running, deviceCode: { userCode: event.userCode, verificationUri: event.verificationUri } };
    case "progress":
      return { ...running, progress: event.message };
    case "info":
      return { ...running, info: event.message };
    case "prompt":
      return { ...running, prompts: [...state.prompts.filter((p) => p.promptId !== event.promptId), event] };
    case "prompt_end":
      return { ...running, prompts: state.prompts.filter((p) => p.promptId !== event.promptId) };
    case "done":
      return { ...state, status: "done", prompts: [] };
    case "failed":
      return { ...state, status: "failed", prompts: [], failure: { reason: event.reason, message: event.message } };
  }
}

/** Removes a prompt once the user answered it. */
export function answerSignInPrompt(state: SignInState, promptId: string): SignInState {
  return { ...state, prompts: state.prompts.filter((p) => p.promptId !== promptId) };
}
