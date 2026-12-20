// Run: node --test app/src/lib/authCallback.test.ts   (Node >= 22.6)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { expoGoRedirect, parseAuthCallback } from "./authCallback.ts";

describe("parseAuthCallback", () => {
  it("reads a PKCE code from the app scheme", () => {
    assert.deepEqual(parseAuthCallback("carping://auth-callback?code=abc123"), { kind: "code", code: "abc123" });
  });

  it("reads a PKCE code from an Expo Go URL", () => {
    assert.deepEqual(
      parseAuthCallback("exp://192.168.1.5:8081/--/auth-callback?code=xyz"),
      { kind: "code", code: "xyz" },
    );
  });

  it("reads implicit-flow tokens from the fragment", () => {
    assert.deepEqual(
      parseAuthCallback("carping://auth-callback#access_token=AT&refresh_token=RT&expires_in=3600&token_type=bearer"),
      { kind: "tokens", accessToken: "AT", refreshToken: "RT" },
    );
  });

  it("returns the error description for an expired link", () => {
    assert.deepEqual(
      parseAuthCallback("carping://auth-callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"),
      { kind: "error", message: "Email link is invalid or has expired" },
    );
  });

  it("ignores other app links and callbacks without credentials", () => {
    assert.equal(parseAuthCallback("carping://invite?x=1"), null);
    assert.equal(parseAuthCallback("carping://auth-callback"), null);
    assert.equal(parseAuthCallback("carping://auth-callback/?foo=bar"), null);
  });
});

describe("expoGoRedirect", () => {
  it("uses the exps:// link of a tunnel dev server", () => {
    assert.equal(
      expoGoRedirect("exps://n379mz8-anonymous-8081.exp.direct/--/", "n379mz8-anonymous-8081.exp.direct"),
      "exps://n379mz8-anonymous-8081.exp.direct/--/auth-callback",
    );
  });
  it("uses the exp:// link on the local network", () => {
    assert.equal(expoGoRedirect("exp://192.168.1.5:8081", null), "exp://192.168.1.5:8081/--/auth-callback");
  });
  it("builds the link from the host when Expo Go gives no linking URI", () => {
    assert.equal(expoGoRedirect(null, "abc-anonymous-8081.exp.direct"), "exps://abc-anonymous-8081.exp.direct/--/auth-callback");
    assert.equal(expoGoRedirect("carping://", "192.168.1.5:8081"), "exp://192.168.1.5:8081/--/auth-callback");
  });
  it("prefers the dev server the bundle came from", () => {
    assert.equal(
      expoGoRedirect("carping://", null, "https://n379mz8-anonymous-8081.exp.direct/index.bundle?platform=android&dev=true"),
      "exps://n379mz8-anonymous-8081.exp.direct/--/auth-callback",
    );
    assert.equal(
      expoGoRedirect(null, null, "http://192.168.1.5:8081/index.bundle?platform=android"),
      "exp://192.168.1.5:8081/--/auth-callback",
    );
  });
  it("returns null outside Expo Go", () => {
    assert.equal(expoGoRedirect("carping://", null), null);
  });
});
