import { Redirect } from "expo-router";

/**
 * The sign-in app link (`yishan://auth/callback`). The auth browser session reads the
 * code itself; when the system also opens this route (Android), go back home.
 */
export default function SignInCallbackScreen() {
  return <Redirect href="/" />;
}
