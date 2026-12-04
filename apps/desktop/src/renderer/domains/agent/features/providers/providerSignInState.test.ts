import { describe, expect, it } from "vitest";
import { INITIAL_SIGN_IN_STATE, answerSignInPrompt, reduceSignIn } from "./providerSignInState";

const started = { ...INITIAL_SIGN_IN_STATE, status: "starting" as const };

describe("reduceSignIn", () => {
  it("follows a browser sign-in to its end", () => {
    let state = reduceSignIn(started, { type: "auth_url", url: "https://auth.test", instructions: "go" });
    expect(state).toMatchObject({ status: "running", authUrl: "https://auth.test" });
    state = reduceSignIn(state, { type: "prompt", promptId: "p1", kind: "manual_code", message: "paste" });
    expect(state.prompts.map((p) => p.promptId)).toEqual(["p1"]);
    state = reduceSignIn(state, { type: "prompt_end", promptId: "p1" });
    expect(state.prompts).toEqual([]);
    state = reduceSignIn(state, { type: "done" });
    expect(state.status).toBe("done");
    expect(reduceSignIn(state, { type: "progress", message: "late" })).toBe(state);
  });

  it("keeps the device code, drops answered prompts, and records a failure", () => {
    let state = reduceSignIn(started, {
      type: "device_code",
      userCode: "AB-12",
      verificationUri: "https://x.test/device",
    });
    expect(state.deviceCode).toEqual({ userCode: "AB-12", verificationUri: "https://x.test/device" });
    state = reduceSignIn(state, {
      type: "prompt",
      promptId: "p2",
      kind: "select",
      message: "How?",
      options: [{ id: "b", label: "B" }],
    });
    expect(answerSignInPrompt(state, "p2").prompts).toEqual([]);
    state = reduceSignIn(state, { type: "failed", reason: "timeout" });
    expect(state).toMatchObject({ status: "failed", prompts: [], failure: { reason: "timeout" } });
  });
});
