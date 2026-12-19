import { createRemoteJWKSet, errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { AccountRole } from "@/shared/api";
import { failure } from "@/server/http";
import {
  appendSetCookie,
  createSession,
  sessionSigningKey,
  sessionCookie,
  type SessionEnvironment,
} from "./session";
import { GoogleAccountError, resolveGoogleAccount, resolveGoogleSignInAccount } from "./googleAccount";

const GOOGLE_CALLBACK_PATH = "/api/v1/auth/google/callback";
const GOOGLE_STATE_COOKIE = "ternskool_google_state";
const GOOGLE_STATE_LIFETIME_SECONDS = 10 * 60;
const GOOGLE_STATE_ISSUER = "ternskool-google-oauth";
const GOOGLE_STATE_AUDIENCE = "ternskool-google-callback";
const GOOGLE_AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const GOOGLE_TOKEN_ERRORS = new Set([
  "invalid_grant",
  "invalid_client",
  "invalid_request",
  "unauthorized_client",
  "unsupported_grant_type",
  "invalid_scope",
  "server_error",
  "temporarily_unavailable",
]);
const emailSchema = z.string().max(254).email();
const nameSchema = z.string().trim().min(1).max(100);

export interface GoogleEnvironment extends SessionEnvironment {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_CALLBACK_URL?: string;
}

type GoogleErrorCode =
  | "oauth_not_configured"
  | "oauth_client_rejected"
  | "invalid_callback"
  | "invalid_state"
  | "state_expired"
  | "cancelled"
  | "expired_code"
  | "unverified_email"
  | "account_link_conflict"
  | "account_unavailable"
  | "account_not_registered"
  | "google_profile_unavailable"
  | "google_failed";

type GoogleIntent = "login" | "register";

export class GoogleOAuthError extends Error {
  constructor(public readonly code: GoogleErrorCode) {
    super(code);
    this.name = "GoogleOAuthError";
  }
}

function googleConfiguration(environment: GoogleEnvironment): {
  clientId: string;
  clientSecret: string;
  callbackUrl: URL;
} {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_CALLBACK_URL } = environment;
  if (!clientId || !clientSecret || !GOOGLE_CALLBACK_URL) {
    throw new GoogleOAuthError("oauth_not_configured");
  }

  let callbackUrl: URL;
  try {
    callbackUrl = new URL(GOOGLE_CALLBACK_URL);
  } catch {
    throw new GoogleOAuthError("invalid_callback");
  }

  const localHttp = environment.APP_ENV === "local"
    && callbackUrl.protocol === "http:"
    && ["localhost", "127.0.0.1", "[::1]"].includes(callbackUrl.hostname);
  if (
    (!localHttp && callbackUrl.protocol !== "https:")
    || callbackUrl.pathname !== GOOGLE_CALLBACK_PATH
    || callbackUrl.search
    || callbackUrl.hash
    || callbackUrl.username
    || callbackUrl.password
  ) {
    throw new GoogleOAuthError("invalid_callback");
  }

  return { clientId, clientSecret, callbackUrl };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomValue(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function secureCookie(environment: GoogleEnvironment): string {
  return environment.APP_ENV === "local" ? "" : "; Secure";
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(valueParts.join("="));
    } catch {
      return null;
    }
  }
  return null;
}

function stateCookie(token: string, environment: GoogleEnvironment): string {
  const expires = new Date(Date.now() + GOOGLE_STATE_LIFETIME_SECONDS * 1000).toUTCString();
  return `${GOOGLE_STATE_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${GOOGLE_STATE_LIFETIME_SECONDS}; Expires=${expires}${secureCookie(environment)}`;
}

function clearStateCookie(environment: GoogleEnvironment): string {
  return `${GOOGLE_STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureCookie(environment)}`;
}

function redirectToAuthPage(
  callbackUrl: URL,
  error: GoogleErrorCode,
  environment: GoogleEnvironment,
  intent: GoogleIntent = "login",
): Response {
  const destination = new URL(intent === "register" ? "/register" : "/login", callbackUrl.origin);
  destination.searchParams.set("error", error);
  return appendSetCookie(Response.redirect(destination, 303), clearStateCookie(environment));
}

function callbackRequestMatches(request: Request, callbackUrl: URL): boolean {
  const actual = new URL(request.url);
  return actual.origin === callbackUrl.origin && actual.pathname === callbackUrl.pathname;
}

function selectedRole(request: Request): AccountRole | null {
  const values = new URL(request.url).searchParams.getAll("role");
  if (values.length !== 1) return null;
  return values[0] === "INTERN" || values[0] === "INSTRUCTOR" ? values[0] : null;
}

function selectedIntent(request: Request): GoogleIntent | null {
  const values = new URL(request.url).searchParams.getAll("intent");
  const role = selectedRole(request);
  if (values.length !== 1) return null;
  if (values[0] === "login" && new URL(request.url).searchParams.getAll("role").length === 0) return "login";
  if (values[0] === "register" && role) return "register";
  return null;
}

function intentHint(request: Request): GoogleIntent {
  const value = new URL(request.url).searchParams.get("intent");
  if (value === "register") return "register";
  return "login";
}

export async function beginGoogleOAuth(request: Request, environment: GoogleEnvironment): Promise<Response> {
  const configuration = googleConfiguration(environment);
  const intent = selectedIntent(request);
  const redirectIntent = intent ?? intentHint(request);
  if (new URL(request.url).origin !== configuration.callbackUrl.origin) {
    return redirectToAuthPage(configuration.callbackUrl, "invalid_callback", environment, redirectIntent);
  }
  if (!intent) return redirectToAuthPage(configuration.callbackUrl, "invalid_state", environment, redirectIntent);

  const role = selectedRole(request);

  const state = randomValue();
  const nonce = randomValue();
  const verifier = randomValue();
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  )));
  const stateToken = await new SignJWT({ nonce, intent, ...(role ? { role } : {}), verifier })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(GOOGLE_STATE_ISSUER)
    .setAudience(GOOGLE_STATE_AUDIENCE)
    .setJti(state)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(sessionSigningKey(environment));

  const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  authorizationUrl.search = new URLSearchParams({
    client_id: configuration.clientId,
    redirect_uri: configuration.callbackUrl.href,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  return appendSetCookie(
    Response.redirect(authorizationUrl, 302),
    stateCookie(stateToken, environment),
  );
}

function oneQueryValue(request: Request, key: string): string | null {
  const values = new URL(request.url).searchParams.getAll(key);
  return values.length === 1 ? values[0] : null;
}

function callbackError(error: unknown): GoogleErrorCode {
  if (error instanceof GoogleOAuthError) return error.code;
  if (error instanceof GoogleAccountError) return error.code;
  if (error instanceof joseErrors.JWTExpired) return "state_expired";
  return "google_failed";
}

function networkErrorDetails(error: unknown): {
  errorType: string;
  networkErrorType?: string;
  networkErrorCode?: string;
} {
  const cause = error instanceof Error ? error.cause : undefined;
  const networkErrorType = cause instanceof Error ? cause.name : undefined;
  const rawCode = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
  const networkErrorCode = typeof rawCode === "string" && /^[A-Z0-9_]{1,64}$/.test(rawCode)
    ? rawCode
    : undefined;
  return {
    errorType: error instanceof Error ? error.name : "unknown",
    ...(networkErrorType ? { networkErrorType } : {}),
    ...(networkErrorCode ? { networkErrorCode } : {}),
  };
}

async function exchangeCode(
  code: string,
  verifier: string,
  configuration: ReturnType<typeof googleConfiguration>,
  requestId: string | null,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      redirect: "manual",
      body: new URLSearchParams({
        code,
        client_id: configuration.clientId,
        client_secret: configuration.clientSecret,
        redirect_uri: configuration.callbackUrl.href,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
  } catch (error) {
    console.error(JSON.stringify({
      event: "google_oauth_token_exchange_failed",
      requestId,
      failure: "network",
      ...networkErrorDetails(error),
    }));
    throw new GoogleOAuthError("google_failed");
  }

  if (response.status >= 300 && response.status < 400) {
    console.error(JSON.stringify({
      event: "google_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      failure: "unexpected_redirect",
    }));
    throw new GoogleOAuthError("google_failed");
  }

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    console.error(JSON.stringify({
      event: "google_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      failure: "invalid_response",
    }));
    throw new GoogleOAuthError("google_failed");
  }
  const tokenData = typeof responseBody === "object" && responseBody !== null
    ? responseBody as Record<string, unknown>
    : null;
  if (!response.ok) {
    const providerErrorValue = tokenData?.error;
    const providerError = typeof providerErrorValue === "string" && GOOGLE_TOKEN_ERRORS.has(providerErrorValue)
      ? providerErrorValue
      : "other";
    console.error(JSON.stringify({
      event: "google_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      providerError,
    }));
    if (providerError === "invalid_grant") throw new GoogleOAuthError("expired_code");
    if (providerError === "invalid_client" || providerError === "unauthorized_client") {
      throw new GoogleOAuthError("oauth_client_rejected");
    }
    throw new GoogleOAuthError("google_failed");
  }
  if (!tokenData || typeof tokenData.id_token !== "string") {
    console.error(JSON.stringify({
      event: "google_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      failure: "missing_id_token",
    }));
    throw new GoogleOAuthError("google_failed");
  }
  return tokenData.id_token;
}

export function googleIdentityFromClaims(payload: Record<string, unknown>, expectedNonce: string): {
  subject: string;
  email: string;
  firstName: string;
  lastName: string;
} {
  if (payload.nonce !== expectedNonce) throw new GoogleOAuthError("invalid_state");
  if (payload.email_verified !== true && payload.email_verified !== "true") {
    throw new GoogleOAuthError("unverified_email");
  }
  if (
    typeof payload.sub !== "string"
    || payload.sub.length > 255
    || typeof payload.email !== "string"
    || !emailSchema.safeParse(payload.email).success
  ) {
    throw new GoogleOAuthError("google_profile_unavailable");
  }

  const fullName = typeof payload.name === "string" ? payload.name.trim().split(/\s+/).filter(Boolean) : [];
  const firstName = typeof payload.given_name === "string" ? payload.given_name.trim() : fullName.shift() ?? "";
  const lastName = typeof payload.family_name === "string" ? payload.family_name.trim() : fullName.join(" ");
  const parsedFirstName = nameSchema.safeParse(firstName);
  const parsedLastName = nameSchema.safeParse(lastName);
  if (!parsedFirstName.success || !parsedLastName.success) {
    throw new GoogleOAuthError("google_profile_unavailable");
  }
  return {
    subject: payload.sub,
    email: payload.email,
    firstName: parsedFirstName.data,
    lastName: parsedLastName.data,
  };
}

export async function finishGoogleOAuth(request: Request, environment: GoogleEnvironment): Promise<Response> {
  const configuration = googleConfiguration(environment);
  if (!callbackRequestMatches(request, configuration.callbackUrl)) {
    return redirectToAuthPage(configuration.callbackUrl, "invalid_callback", environment);
  }

  const state = oneQueryValue(request, "state");
  const stateToken = readCookie(request.headers.get("cookie"), GOOGLE_STATE_COOKIE);
  if (!state || !stateToken) return redirectToAuthPage(configuration.callbackUrl, "invalid_state", environment);

  let statePayload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    ({ payload: statePayload } = await jwtVerify(stateToken, sessionSigningKey(environment), {
      algorithms: ["HS256"],
      issuer: GOOGLE_STATE_ISSUER,
      audience: GOOGLE_STATE_AUDIENCE,
      requiredClaims: ["jti", "exp", "iat"],
    }));
  } catch (error) {
    return redirectToAuthPage(configuration.callbackUrl, callbackError(error) === "state_expired" ? "state_expired" : "invalid_state", environment);
  }

  const intent = statePayload.intent;
  const redirectIntent: GoogleIntent = intent === "register" ? "register" : "login";
  if (statePayload.jti !== state) return redirectToAuthPage(configuration.callbackUrl, "invalid_state", environment, redirectIntent);
  const role = statePayload.role;
  const nonce = statePayload.nonce;
  const verifier = statePayload.verifier;
  if (
    (intent !== "login" && intent !== "register")
    || (intent === "register" && role !== "INTERN" && role !== "INSTRUCTOR")
    || (intent === "login" && role !== undefined)
    ||
    typeof nonce !== "string"
    || typeof verifier !== "string"
  ) return redirectToAuthPage(configuration.callbackUrl, "invalid_state", environment, redirectIntent);

  const errorValues = new URL(request.url).searchParams.getAll("error");
  if (errorValues.length > 1) return redirectToAuthPage(configuration.callbackUrl, "invalid_state", environment, redirectIntent);
  const googleError = errorValues[0] ?? null;
  if (googleError) {
    return redirectToAuthPage(configuration.callbackUrl, googleError === "access_denied" ? "cancelled" : "google_failed", environment, redirectIntent);
  }
  const code = oneQueryValue(request, "code");
  if (!code) return redirectToAuthPage(configuration.callbackUrl, "expired_code", environment, redirectIntent);

  const requestId = request.headers.get("x-request-id");
  let failureStage = "token_exchange";
  try {
    const idToken = await exchangeCode(code, verifier, configuration, requestId);
    failureStage = "id_token_verification";
    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: configuration.clientId,
      requiredClaims: ["sub", "iss", "aud", "iat", "exp"],
    });
    failureStage = "identity_validation";
    const identity = googleIdentityFromClaims(payload, nonce);
    failureStage = "account_resolution";
    const account = intent === "register"
      ? await resolveGoogleAccount(environment, identity, role as AccountRole)
      : await resolveGoogleSignInAccount(environment, identity);
    failureStage = "session_creation";
    const issued = await createSession(account.id, environment, request.headers.get("user-agent"));
    const destination = new URL(account.role === "INTERN" ? "/intern" : "/instructor", configuration.callbackUrl.origin);
    const response = Response.redirect(destination, 303);
    const withStateCookieCleared = appendSetCookie(response, clearStateCookie(environment));
    return appendSetCookie(withStateCookieCleared, sessionCookie(issued.token, issued.expiresAt, environment));
  } catch (error) {
    if (error instanceof GoogleOAuthError && error.code === "google_failed") {
      console.error(JSON.stringify({
        event: "google_oauth_completion_failed",
        requestId,
        stage: failureStage,
        errorCode: error.code,
      }));
    } else if (!(error instanceof GoogleOAuthError) && !(error instanceof GoogleAccountError)) {
      console.error(JSON.stringify({
        event: "google_oauth_completion_failed",
        requestId,
        stage: failureStage,
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
    return redirectToAuthPage(configuration.callbackUrl, callbackError(error), environment, redirectIntent);
  }
}

export function googleOAuthErrorResponse(request: Request, error: unknown, environment: GoogleEnvironment): Response {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  try {
    return redirectToAuthPage(
      googleConfiguration(environment).callbackUrl,
      callbackError(error),
      environment,
      intentHint(request),
    );
  } catch (configurationError) {
    if (!(configurationError instanceof GoogleOAuthError)) throw configurationError;
    return failure(
      requestId,
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google sign-in is not available right now.",
    );
  }
}
