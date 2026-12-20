import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Linking from "expo-linking";
import { NativeModules } from "react-native";
import { supabase } from "./supabase";
import { AUTH_CALLBACK_PATH, expoGoRedirect, parseAuthCallback } from "./authCallback";

/**
 * Where the sign-in email sends the user back to.
 * Dev/production build: carping://auth-callback. Expo Go: exp://<host>/--/auth-callback.
 * Each must be listed under Authentication > URL Configuration > Redirect URLs.
 */
export const AUTH_REDIRECT_URL = resolveRedirectUrl();

function isExpoGo(): boolean {
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === "expo" ||
    Constants.expoGoConfig != null
  );
}

/** URL the JS bundle was loaded from (the dev server), or null in a release build. */
function bundleUrl(): string | null {
  const source = NativeModules.SourceCode as
    | { scriptURL?: string; getConstants?: () => { scriptURL?: string } }
    | undefined;
  return source?.getConstants?.().scriptURL ?? source?.scriptURL ?? null;
}

function resolveRedirectUrl(): string {
  if (isExpoGo()) {
    const url = expoGoRedirect(Constants.linkingUri, Constants.expoConfig?.hostUri, bundleUrl());
    if (url) return url;
  }
  return Linking.createURL(AUTH_CALLBACK_PATH);
}

// Shown in the dev server window, to check which link the email will open.
if (__DEV__) {
  console.log(`[auth] sign-in link returns to ${AUTH_REDIRECT_URL}`);
  console.log(
    `[auth] env=${Constants.executionEnvironment} owner=${Constants.appOwnership} go=${Constants.expoGoConfig != null} ` +
      `linking=${Constants.linkingUri} host=${Constants.expoConfig?.hostUri} bundle=${bundleUrl()}`,
  );
}

/**
 * Signs the user in from a callback URL. Returns null when the URL is not a
 * sign-in link, otherwise an error message or "" on success.
 */
export async function completeSignInFromUrl(url: string): Promise<string | null> {
  const cb = parseAuthCallback(url);
  if (!cb) return null;
  if (cb.kind === "error") return cb.message;

  const { error } =
    cb.kind === "code"
      ? await supabase.auth.exchangeCodeForSession(cb.code)
      : await supabase.auth.setSession({ access_token: cb.accessToken, refresh_token: cb.refreshToken });
  return error ? error.message : "";
}

/** Handles the link that opened the app and any link that arrives while it runs. */
export function listenForSignInLinks(onError: (message: string) => void): () => void {
  const handle = async (url: string | null) => {
    if (!url) return;
    const result = await completeSignInFromUrl(url);
    if (result) onError(result);
  };
  void Linking.getInitialURL().then(handle);
  const sub = Linking.addEventListener("url", ({ url }) => void handle(url));
  return () => sub.remove();
}
