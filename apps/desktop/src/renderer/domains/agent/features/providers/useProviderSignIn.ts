import type { AgentLoginEvent } from "@shared/contracts/agentLogin";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ProviderSignIn, openSignInPage, startProviderSignIn } from "../../runtime/providerSignIn";
import { INITIAL_SIGN_IN_STATE, type SignInState, answerSignInPrompt, reduceSignIn } from "./providerSignInState";

/** Starts a sign-in to a target and delivers its events. */
export type BeginSignIn = (target: string, onEvent: (event: AgentLoginEvent) => void) => Promise<ProviderSignIn>;

/**
 * Runs one provider's subscription sign-in for the credential dialog. The
 * sign-in page opens in the system browser as soon as the daemon reports it;
 * a sign-in still running when the dialog closes is cancelled.
 */
export function useProviderSignIn(onDone: (providerId: string) => void) {
  return useSignIn(startProviderSignIn, onDone);
}

/**
 * Runs one sign-in that begin starts, to a provider or an MCP server, as
 * useProviderSignIn describes.
 */
export function useSignIn(begin: BeginSignIn, onDone: (target: string) => void) {
  const [state, setState] = useState<SignInState>(INITIAL_SIGN_IN_STATE);
  const signInRef = useRef<ProviderSignIn | null>(null);
  const attemptRef = useRef(0);
  const targetRef = useRef("");
  const beginRef = useRef(begin);
  beginRef.current = begin;
  const openedUrlRef = useRef<string | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const release = useCallback(() => {
    signInRef.current?.dispose();
    signInRef.current = null;
  }, []);

  const start = useCallback(
    async (target: string) => {
      release();
      attemptRef.current += 1;
      const attempt = attemptRef.current;
      targetRef.current = target;
      openedUrlRef.current = null;
      setState({ ...INITIAL_SIGN_IN_STATE, status: "starting" });
      try {
        const signIn = await beginRef.current(target, (event) => {
          if (attemptRef.current === attempt) setState((current) => reduceSignIn(current, event));
        });
        if (attemptRef.current !== attempt) {
          // Reset while the daemon started it: nothing shows this sign-in any more.
          signIn.dispose();
          await signIn.cancel().catch(() => undefined);
          return;
        }
        signInRef.current = signIn;
      } catch (error) {
        if (attemptRef.current !== attempt) return;
        setState({
          ...INITIAL_SIGN_IN_STATE,
          status: "failed",
          failure: { reason: "start", message: getErrorMessage(error) },
        });
      }
    },
    [release],
  );

  const respond = useCallback(async (promptId: string, value: string) => {
    setState((current) => answerSignInPrompt(current, promptId));
    try {
      await signInRef.current?.respond(promptId, value);
    } catch (error) {
      setState((current) => ({
        ...current,
        status: "failed",
        failure: { reason: "failed", message: getErrorMessage(error) },
      }));
    }
  }, []);

  const cancel = useCallback(async () => {
    await signInRef.current?.cancel().catch(() => undefined);
  }, []);

  const reset = useCallback(() => {
    attemptRef.current += 1;
    void signInRef.current?.cancel().catch(() => undefined);
    release();
    setState(INITIAL_SIGN_IN_STATE);
  }, [release]);

  useEffect(() => {
    if (state.authUrl && openedUrlRef.current !== state.authUrl) {
      openedUrlRef.current = state.authUrl;
      void openSignInPage(state.authUrl);
    }
  }, [state.authUrl]);

  useEffect(() => {
    if (state.status === "done" || state.status === "failed") release();
    if (state.status === "done") onDoneRef.current(targetRef.current);
  }, [release, state.status]);

  useEffect(() => reset, [reset]);

  return { state, start, respond, cancel, reset };
}
