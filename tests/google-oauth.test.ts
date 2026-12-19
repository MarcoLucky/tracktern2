import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { createLocalBindings } from "./helpers/local-d1";
import { beginGoogleOAuth, finishGoogleOAuth, googleIdentityFromClaims } from "../src/server/auth/google";
import { GoogleAccountError, resolveGoogleAccount } from "../src/server/auth/googleAccount";

const sessionSecret = "local-worker-session-secret-with-at-least-thirty-two-characters";
const callbackUrl = "http://localhost:5173/api/v1/auth/google/callback";
let platform: Awaited<ReturnType<typeof createLocalBindings>>;
let dispose: (() => Promise<void>) | undefined;

function googleEnvironment() {
  return {
    DB: platform.env.DB,
    APP_ENV: "local",
    SESSION_JWT_SECRET: sessionSecret,
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret",
    GOOGLE_CALLBACK_URL: callbackUrl,
  };
}

async function stateCookie(state: string, expiresAt: number, role: "INTERN" | "INSTRUCTOR" = "INTERN") {
  const token = await new SignJWT({
    nonce: "test-nonce",
    intent: "register",
    role,
    verifier: "test-code-verifier",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("ternskool-google-oauth")
    .setAudience("ternskool-google-callback")
    .setJti(state)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(new TextEncoder().encode(sessionSecret));
  return `ternskool_google_state=${encodeURIComponent(token)}`;
}

describe("Google sign-in identity handling", () => {
  beforeAll(async () => {
    platform = await createLocalBindings();
    dispose = platform.dispose;
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    if (dispose) await dispose();
  });

  it("creates a first-time Intern account and uses the stored role on later Google sign-ins", async () => {
    const identity = {
      subject: "google-subject-intern",
      email: "first.intern@example.invalid",
      firstName: "First",
      lastName: "Intern",
    };
    const created = await resolveGoogleAccount({ DB: platform.env.DB }, identity, "INTERN");
    expect(created).toMatchObject({ role: "INTERN", internCode: expect.stringMatching(/^\d{5}$/) });

    const returning = await resolveGoogleAccount({ DB: platform.env.DB }, identity, "INSTRUCTOR");
    expect(returning).toEqual(created);
    const user = await platform.env.DB.prepare(
      "SELECT role, email_verified_at, password_hash FROM users WHERE id = ?",
    ).bind(created.id).first<Record<string, unknown>>();
    expect(user).toMatchObject({ role: "INTERN", password_hash: null });
    expect(user?.email_verified_at).toBeTruthy();
  });

  it("creates an Instructor without an Intern profile", async () => {
    const created = await resolveGoogleAccount({ DB: platform.env.DB }, {
      subject: "google-subject-instructor",
      email: "first.instructor@example.invalid",
      firstName: "First",
      lastName: "Instructor",
    }, "INSTRUCTOR");
    expect(created).toMatchObject({ role: "INSTRUCTOR" });
    expect("internCode" in created).toBe(false);
    await expect(platform.env.DB.prepare("SELECT user_id FROM instructor_profiles WHERE user_id = ?")
      .bind(created.id).first()).resolves.toEqual({ user_id: created.id });
  });

  it("does not automatically link a Google identity to an existing email account", async () => {
    const email = "existing.password@example.invalid";
    await platform.env.DB.prepare(`
      INSERT INTO users (
        id, first_name, last_name, email, normalized_email, password_hash,
        role, email_verified_at, status, created_at, updated_at
      ) VALUES ('existing-password-account', 'Existing', 'Account', ?, ?, 'password-hash', 'INSTRUCTOR', NULL, 'ACTIVE', ?, ?)
    `).bind(email, email, new Date().toISOString(), new Date().toISOString()).run();
    await platform.env.DB.prepare("INSERT INTO instructor_profiles (user_id) VALUES ('existing-password-account')").run();

    await expect(resolveGoogleAccount({ DB: platform.env.DB }, {
      subject: "google-subject-conflict",
      email,
      firstName: "Existing",
      lastName: "Account",
    }, "INTERN")).rejects.toBeInstanceOf(GoogleAccountError);
  });

  it("rejects unverified Google email claims", () => {
    expect(() => googleIdentityFromClaims({
      sub: "google-subject-unverified",
      email: "unverified@example.invalid",
      email_verified: false,
      given_name: "Unverified",
      family_name: "Person",
      nonce: "expected-nonce",
    }, "expected-nonce")).toThrowError(expect.objectContaining({ code: "unverified_email" }));
  });

  it("starts a role-hinted Authorization Code + PKCE flow with a protected state cookie", async () => {
    const response = await beginGoogleOAuth(new Request("http://localhost:5173/api/v1/auth/google?intent=register&role=INSTRUCTOR"), googleEnvironment());
    const authorization = new URL(response.headers.get("location") ?? "");
    expect(authorization.origin).toBe("https://accounts.google.com");
    expect(authorization.searchParams.get("response_type")).toBe("code");
    expect(authorization.searchParams.get("scope")).toBe("openid email profile");
    expect(authorization.searchParams.get("role")).toBeNull();
    expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorization.searchParams.get("code_challenge")).toBeTruthy();
    expect(response.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Lax");
  });

  it("rejects a mismatched OAuth state and handles Google cancellation", async () => {
    const state = "matching-state";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600);
    const environment = googleEnvironment();

    const mismatch = await finishGoogleOAuth(new Request(`${callbackUrl}?state=attacker-state&error=access_denied`, {
      headers: { cookie },
    }), environment);
    expect(new URL(mismatch.headers.get("location") ?? "").searchParams.get("error")).toBe("invalid_state");

    const cancelled = await finishGoogleOAuth(new Request(`${callbackUrl}?state=${state}&error=access_denied`, {
      headers: { cookie },
    }), environment);
    expect(new URL(cancelled.headers.get("location") ?? "").searchParams.get("error")).toBe("cancelled");
    expect(cancelled.headers.get("set-cookie")).toContain("ternskool_google_state=; Path=/");
  });

  it("reports an expired Google authorization code without creating a session", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })));
    const state = "expired-code-state";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600);
    const response = await finishGoogleOAuth(new Request(`${callbackUrl}?state=${state}&code=expired-code`, {
      headers: { cookie },
    }), googleEnvironment());
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("error")).toBe("expired_code");
  });

  it("reports an invalid Google OAuth client and logs only redacted exchange diagnostics", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "invalid_client" }, { status: 401 })));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const state = "invalid-client-state";
    const authorizationCode = "single-use-google-authorization-code";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600);
    try {
      const response = await finishGoogleOAuth(new Request(
        `${callbackUrl}?state=${state}&code=${authorizationCode}`,
        { headers: { cookie, "x-request-id": "oauth-failure-test-request" } },
      ), googleEnvironment());
      expect(new URL(response.headers.get("location") ?? "").searchParams.get("error")).toBe("oauth_client_rejected");
      const logged = log.mock.calls.map(([entry]) => String(entry)).join("\n");
      expect(logged).toContain('"providerError":"invalid_client"');
      expect(logged).toContain('"requestId":"oauth-failure-test-request"');
      expect(logged).not.toContain(authorizationCode);
      expect(logged).not.toContain("google-client-secret");
    } finally {
      log.mockRestore();
    }
  });

  it("logs safe transport error codes when Google cannot be reached", async () => {
    const networkError = Object.assign(new Error("Connection failed"), { code: "ECONNREFUSED" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed", { cause: networkError });
    }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const state = "network-failure-state";
    const authorizationCode = "single-use-google-authorization-code";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600);
    try {
      const response = await finishGoogleOAuth(new Request(
        `${callbackUrl}?state=${state}&code=${authorizationCode}`,
        { headers: { cookie, "x-request-id": "oauth-network-test-request" } },
      ), googleEnvironment());
      expect(new URL(response.headers.get("location") ?? "").searchParams.get("error")).toBe("google_failed");
      const logged = log.mock.calls.map(([entry]) => String(entry)).join("\n");
      expect(logged).toContain('"networkErrorType":"Error"');
      expect(logged).toContain('"networkErrorCode":"ECONNREFUSED"');
      expect(logged).not.toContain(authorizationCode);
      expect(logged).not.toContain("google-client-secret");
    } finally {
      log.mockRestore();
    }
  });

  it("uses Workers-compatible manual redirects and rejects token endpoint redirects", async () => {
    let redirectMode: RequestInit["redirect"] | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      redirectMode = init?.redirect;
      return Response.redirect("https://unexpected.example.invalid/token", 302);
    }));
    const state = "redirect-response-state";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600);
    const response = await finishGoogleOAuth(new Request(`${callbackUrl}?state=${state}&code=valid-code`, {
      headers: { cookie },
    }), googleEnvironment());
    expect(redirectMode).toBe("manual");
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("error")).toBe("google_failed");
  });

  it("verifies a Google ID token, creates the selected account, and issues a session", async () => {
    const keyPair = await crypto.subtle.generateKey({
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    }, true, ["sign", "verify"]);
    const kid = "google-test-key";
    const jwk = {
      ...await crypto.subtle.exportKey("jwk", keyPair.publicKey),
      kid,
      alg: "RS256",
      use: "sig",
    };
    const idToken = await new SignJWT({
      nonce: "test-nonce",
      email: "oauth.success@example.invalid",
      email_verified: true,
      given_name: "OAuth",
      family_name: "Success",
    })
      .setProtectedHeader({ alg: "RS256", kid })
      .setIssuer("https://accounts.google.com")
      .setAudience("google-client-id")
      .setSubject("google-subject-success")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(keyPair.privateKey);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({ id_token: idToken });
      }
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return Response.json({ keys: [jwk] }, { headers: { "Cache-Control": "public, max-age=3600" } });
      }
      throw new Error("Unexpected Google endpoint.");
    }));

    const state = "successful-google-state";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) + 600, "INTERN");
    const response = await finishGoogleOAuth(new Request(`${callbackUrl}?state=${state}&code=valid-code`, {
      headers: { cookie },
    }), googleEnvironment());
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/intern");
    expect(response.headers.get("set-cookie")).toContain("ternskool_session=");
    expect(await platform.env.DB.prepare(
      "SELECT role FROM users WHERE normalized_email = 'oauth.success@example.invalid'",
    ).first()).toEqual({ role: "INTERN" });
    expect(await platform.env.DB.prepare(
      "SELECT provider_account_id FROM oauth_accounts WHERE provider = 'GOOGLE' AND provider_account_id = 'google-subject-success'",
    ).first()).toEqual({ provider_account_id: "google-subject-success" });
  });

  it("rejects an expired signed OAuth state", async () => {
    const state = "expired-state";
    const cookie = await stateCookie(state, Math.floor(Date.now() / 1000) - 60);
    const response = await finishGoogleOAuth(new Request(`${callbackUrl}?state=${state}&error=access_denied`, {
      headers: { cookie },
    }), googleEnvironment());
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("error")).toBe("state_expired");
  });
});
