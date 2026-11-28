import { openExternalUrl } from "@renderer/domains/browser";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ProviderSignIn, startProviderSignIn } from "../../commands/ysProviderSignIn";
import { INITIAL_SIGN_IN_STATE, type SignInState, answerSignInPrompt, reduceSignIn } from "./providerSignInState";

/**
 * Runs one provider's subscription sign-in for the credential dialog. The
 * sign-in page opens in the system browser as soon as the daemon reports it;
 * a sign-in still running when the dialog closes is cancelled.
 */
export function useProviderSignIn(onDone: (providerId: string) => void) {
  const [state, setState] = useState<SignInState>(INITIAL_SIGN_IN_STATE);
  const signInRef = useRef<ProviderSignIn | null>(null);
  const providerRef = useRef("");
  const openedUrlRef = useRef<string | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const release = useCallback(() => {
    signInRef.current?.dispose();
    signInRef.current = null;
  }, []);

  const start = useCallback(
    async (providerId: string) => {
      release();
      providerRef.current = providerId;
      openedUrlRef.current = null;
      setState({ ...INITIAL_SIGN_IN_STATE, status: "starting" });
      try {
        signInRef.current = await startProviderSignIn(providerId, (event) =>
          setState((current) => reduceSignIn(current, event)),
        );
      } catch (error) {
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
    void signInRef.current?.cancel().catch(() => undefined);
    release();
    setState(INITIAL_SIGN_IN_STATE);
  }, [release]);

  useEffect(() => {
    if (state.authUrl && openedUrlRef.current !== state.authUrl) {
      openedUrlRef.current = state.authUrl;
      void openExternalUrl(state.authUrl).catch(() => undefined);
    }
  }, [state.authUrl]);

  useEffect(() => {
    if (state.status === "done" || state.status === "failed") release();
    if (state.status === "done") onDoneRef.current(providerRef.current);
  }, [release, state.status]);

  useEffect(() => reset, [reset]);

  return { state, start, respond, cancel, reset };
}
