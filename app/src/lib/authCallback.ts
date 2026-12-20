// Pure parser for the sign-in link that Supabase redirects back to the app.
// No React Native imports, so it can be unit-tested with Node.
//
// After the user taps "Sign in" in the email, Supabase verifies the link and
// redirects to carping://auth-callback with one of:
//   ?code=...                                (PKCE flow, used by this app)
//   #access_token=...&refresh_token=...      (implicit flow, older links)
//   ?error=...&error_description=...         (expired or already used link)

export type AuthCallback =
  | { kind: "code"; code: string }
  | { kind: "tokens"; accessToken: string; refreshToken: string }
  | { kind: "error"; message: string };

export const AUTH_CALLBACK_PATH = "auth-callback";

function params(part: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const pair of part.split("&")) {
    if (!pair) continue;
    const i = pair.indexOf("=");
    const key = decodeURIComponent((i === -1 ? pair : pair.slice(0, i)).replace(/\+/g, " "));
    const value = i === -1 ? "" : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, " "));
    out.set(key, value);
  }
  return out;
}

/** Returns null for any URL that is not a sign-in callback. */
export function parseAuthCallback(url: string): AuthCallback | null {
  const hashAt = url.indexOf("#");
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : url.slice(hashAt + 1);
  const queryAt = beforeHash.indexOf("?");
  const path = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);

  if (!path.replace(/\/+$/, "").endsWith(AUTH_CALLBACK_PATH)) return null;

  const q = params(query);
  const h = params(hash);

  const error = q.get("error_description") ?? h.get("error_description") ?? q.get("error") ?? h.get("error");
  if (error) return { kind: "error", message: error };

  const code = q.get("code");
  if (code) return { kind: "code", code };

  const accessToken = h.get("access_token");
  const refreshToken = h.get("refresh_token");
  if (accessToken && refreshToken) return { kind: "tokens", accessToken, refreshToken };

  return null;
}

/**
 * The redirect for the sign-in email when the app runs inside Expo Go.
 * Expo Go only opens exp:// and exps:// links (exps when the dev server runs
 * through --tunnel), never the app's own carping:// scheme.
 * Sources, most reliable first: the URL the JS bundle was loaded from, Expo
 * Go's linking URI, the dev server host. Returns null when none of them works.
 */
export function expoGoRedirect(
  linkingUri: string | null | undefined,
  hostUri: string | null | undefined,
  bundleUrl?: string | null,
): string | null {
  const bundle = bundleUrl ? /^(https?):\/\/([^/?#]+)/.exec(bundleUrl) : null;
  if (bundle) {
    return `${bundle[1] === "https" ? "exps" : "exp"}://${bundle[2]}/--/${AUTH_CALLBACK_PATH}`;
  }
  if (linkingUri && /^exps?:\/\//.test(linkingUri)) {
    return `${linkingUri.replace(/\/--(\/.*)?$/, "").replace(/\/$/, "")}/--/${AUTH_CALLBACK_PATH}`;
  }
  if (hostUri) {
    const host = hostUri.replace(/\/$/, "");
    const secure = /\.exp\.direct(:\d+)?$/.test(host);
    return `${secure ? "exps" : "exp"}://${host}/--/${AUTH_CALLBACK_PATH}`;
  }
  return null;
}
