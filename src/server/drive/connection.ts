import { base64url, createRemoteJWKSet, jwtVerify } from "jose";
import { RequestError } from "@/server/http";
import type { AuthenticatedActor } from "@/server/auth/session";

export interface DriveEnvironment {
  DB: D1Database;
  GOOGLE_DRIVE_ENABLED?: string;
  GOOGLE_DRIVE_CLIENT_ID?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_DRIVE_CLIENT_SECRET?: string;
  GOOGLE_DRIVE_REDIRECT_URI?: string;
  GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY?: string;
  APP_ENV?: string;
}

const scope = "https://www.googleapis.com/auth/drive.file";
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const encoder = new TextEncoder();
const random = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value: string) => base64url.encode(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));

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

export function requireDriveEnabled(env: DriveEnvironment) {
  if (env.GOOGLE_DRIVE_ENABLED !== "true") throw new RequestError(409, "DRIVE_DISABLED", "New Drive connections and uploads are paused.");
}

function config(env: DriveEnvironment) {
  const id = env.GOOGLE_DRIVE_CLIENT_ID, secret = env.GOOGLE_DRIVE_CLIENT_SECRET, redirect = env.GOOGLE_DRIVE_REDIRECT_URI;
  if (!id || id === env.GOOGLE_CLIENT_ID || !secret || !redirect || !/^[A-Za-z0-9_-]{43}$/.test(env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY ?? "")) throw new RequestError(503, "DRIVE_CONFIGURATION", "Drive storage is unavailable.");
  const url = new URL(redirect);
  const local = env.APP_ENV === "local" && url.hostname === "localhost" && url.protocol === "http:";
  if ((!local && url.protocol !== "https:") || url.pathname !== "/api/v1/intern/drive/callback" || url.search || url.hash || url.username || url.password) throw new Error("Invalid Drive callback configuration");
  return { id, secret, redirect };
}

async function encryption(env: DriveEnvironment, user: string, subject: string, iv: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(base64url.decode(env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY!)), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { key, algorithm: { name: "AES-GCM", iv, additionalData: encoder.encode(JSON.stringify([1, user, subject])) } };
}

async function seal(env: DriveEnvironment, user: string, subject: string, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const { key, algorithm } = await encryption(env, user, subject, iv);
  return ["v1", base64url.encode(iv), base64url.encode(new Uint8Array(await crypto.subtle.encrypt(algorithm, key, encoder.encode(token))))].join(".");
}

async function unseal(env: DriveEnvironment, user: string, subject: string, credential: string) {
  const [version, iv, data] = credential.split(".");
  if (version !== "v1") throw new Error("Unknown credential version");
  const { key, algorithm } = await encryption(env, user, subject, Uint8Array.from(base64url.decode(iv)));
  return new TextDecoder().decode(await crypto.subtle.decrypt(algorithm, key, Uint8Array.from(base64url.decode(data))));
}

async function exchange(env: DriveEnvironment, params: Record<string, string>, requestId = crypto.randomUUID()) {
  const { id, secret } = config(env);
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, client_id: id, client_secret: secret }),
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    console.error(JSON.stringify({
      event: "drive_oauth_token_exchange_failed",
      requestId,
      failure: "network",
      ...networkErrorDetails(error),
    }));
    throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is unavailable. Try again later.");
  }
  if (response.status >= 300 && response.status < 400) {
    console.error(JSON.stringify({
      event: "drive_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      failure: "unexpected_redirect",
    }));
    throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is unavailable. Try again later.");
  }
  let result: { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; error?: string };
  try {
    result = await response.json() as typeof result;
  } catch (error) {
    console.error(JSON.stringify({
      event: "drive_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      failure: "invalid_response",
      errorType: error instanceof Error ? error.name : "unknown",
    }));
    throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is unavailable. Try again later.");
  }
  if (!response.ok || !result.access_token) {
    const providerError = typeof result.error === "string" && /^[a-z_]{1,64}$/.test(result.error)
      ? result.error
      : "other";
    console.error(JSON.stringify({
      event: "drive_oauth_token_exchange_failed",
      requestId,
      status: response.status,
      providerError,
    }));
  }
  if (result.error === "invalid_grant") throw new RequestError(409, "DRIVE_RECONNECT", "Reconnect the original Google account from Accomplishment Reports and retry.");
  if (!response.ok || !result.access_token) throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is unavailable. Try again later.");
  return result;
}

type StorageQuotaStatus = "available" | "full" | "unknown";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function quotaBytes(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  return BigInt(value);
}

async function checkStorageQuota(accessToken: string): Promise<StorageQuotaStatus> {
  let response: Response;
  try {
    response = await fetch("https://www.googleapis.com/drive/v3/about?fields=storageQuota(limit,usage)", {
      headers: { Authorization: "Bearer " + accessToken },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException && ["AbortError", "TimeoutError"].includes(error.name)) {
      return "unknown";
    }
    throw error;
  }
  if (!response.ok) return "unknown";

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return "unknown";
    throw error;
  }
  if (!isRecord(body) || !isRecord(body.storageQuota)) return "unknown";
  const limit = quotaBytes(body.storageQuota.limit);
  const usage = quotaBytes(body.storageQuota.usage);
  if (limit === null || usage === null) return "unknown";
  return usage >= limit ? "full" : "available";
}

export async function startDrive(env: DriveEnvironment, actor: AuthenticatedActor, origin: string, switchAccount = false) {
  requireDriveEnabled(env);
  const { id, redirect } = config(env);
  if (origin !== new URL(redirect).origin) throw new RequestError(403, "INVALID_ORIGIN", "Open Accomplishment Reports on the configured application domain.");
  const current = await env.DB.prepare("SELECT subject FROM drive_connections WHERE user_id=?").bind(actor.userId).first<{ subject: string | null }>();
  if (switchAccount && !current?.subject) throw new RequestError(409, "DRIVE_SWITCH_UNAVAILABLE", "Connect a Google account before switching accounts.");
  const state = random(), verifier = random();
  const started = await env.DB.prepare(`INSERT INTO drive_connections(user_id,challenge,verifier,session_id,expires,switching) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET challenge=excluded.challenge, verifier=excluded.verifier, session_id=excluded.session_id,expires=excluded.expires,switching=excluded.switching
      WHERE drive_connections.session_id IS NOT 'disconnecting' OR drive_connections.expires <= ?`)
    .bind(actor.userId, await digest(state), verifier, actor.sessionId, Date.now() + 600000, Number(switchAccount), Date.now()).run();
  if (!started.meta.changes) throw new RequestError(409, "DRIVE_CONNECTION_CHANGED", "Disconnection is in progress. Retry shortly.");
  const query = new URLSearchParams({
    client_id: id, redirect_uri: redirect, response_type: "code", access_type: "offline", prompt: "consent select_account",
    scope: "openid email " + scope, state, nonce: state, code_challenge: await digest(verifier), code_challenge_method: "S256"
  });
  return { url: "https://accounts.google.com/o/oauth2/v2/auth?" + query };
}

export async function finishDrive(env: DriveEnvironment, actor: AuthenticatedActor, url: URL, requestId = crypto.randomUUID()) {
  requireDriveEnabled(env);
  const { id, redirect } = config(env);
  const state = url.searchParams.get("state") ?? "";
  const challenge = await digest(state);
  const claim = random();
  const row = await env.DB.prepare(`UPDATE drive_connections SET challenge=? WHERE user_id=? AND session_id=? AND challenge=? AND expires>?
    RETURNING verifier,subject,credential,switching`).bind(claim, actor.userId, actor.sessionId, challenge, Date.now()).first<{
      verifier: string; subject: string | null; credential: string | null; switching: number;
    }>();
  if (!row || url.origin + url.pathname !== redirect || !url.searchParams.get("code")) throw new RequestError(409, "DRIVE_CANCELLED", "Connection cancelled or expired. Start again from Accomplishment Reports.");
  const tokens = await exchange(env, { code: url.searchParams.get("code")!, code_verifier: row.verifier, redirect_uri: redirect, grant_type: "authorization_code" }, requestId);
  const { payload } = await jwtVerify(tokens.id_token ?? "", jwks, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: id, algorithms: ["RS256"], requiredClaims: ["exp", "sub"] });
  if (!payload.sub || payload.nonce !== state || payload.email_verified !== true || typeof payload.email !== "string" || !tokens.scope?.split(" ").includes(scope)) throw new RequestError(409, "DRIVE_CONSENT", "Allow file access using a verified Google account.");
  const switching = Boolean(row.switching);
  if (row.subject && row.subject !== payload.sub && !switching) throw new RequestError(409, "DRIVE_ACCOUNT_CHANGED", "Use Switch Google account to connect a different account.");
  if (!tokens.access_token) throw new RequestError(503, "DRIVE_UNAVAILABLE", "Google Drive is unavailable. Try again later.");
  const storageQuota = await checkStorageQuota(tokens.access_token);
  if (storageQuota === "full") throw new RequestError(409, "DRIVE_STORAGE_FULL", "This Google Drive account is out of storage and was not connected. Switch to an account with available space.");
  const previous = await env.DB.prepare("SELECT credential FROM drive_connection_history WHERE user_id=? AND subject=?")
    .bind(actor.userId, payload.sub).first<{ credential: string | null }>();
  const credential = tokens.refresh_token
    ? await seal(env, actor.userId, payload.sub, tokens.refresh_token)
    : row.subject === payload.sub ? row.credential : previous?.credential ?? null;
  if (!credential) throw new RequestError(409, "DRIVE_RECONNECT", "Reconnect and allow offline access.");
  const timestamp = new Date().toISOString();
  const [archived, saved] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO drive_connection_history(user_id,subject,email,credential,created_at,updated_at)
      SELECT user_id,subject,email,credential,?,? FROM drive_connections
      WHERE user_id=? AND challenge=? AND subject IS NOT NULL AND email IS NOT NULL AND subject IS NOT ?
      ON CONFLICT(user_id,subject) DO UPDATE SET email=excluded.email,credential=excluded.credential,updated_at=excluded.updated_at`)
      .bind(timestamp, timestamp, actor.userId, claim, payload.sub),
    env.DB.prepare(`UPDATE drive_connections SET subject=?,email=?,credential=?,challenge=NULL,verifier=NULL,session_id=NULL,expires=NULL,switching=0
      WHERE user_id=? AND challenge=? AND expires>?`)
      .bind(payload.sub, payload.email, credential, actor.userId, claim, Date.now()),
    audit(env, actor.userId, switching && row.subject !== payload.sub ? "DRIVE_ACCOUNT_SWITCHED" : "DRIVE_CONNECTED"),
    env.DB.prepare("DELETE FROM drive_connection_history WHERE user_id=? AND subject=?").bind(actor.userId, payload.sub),
  ]);
  if (!saved.meta.changes) {
    if (archived.meta.changes) {
      await env.DB.prepare("DELETE FROM drive_connection_history WHERE user_id=? AND subject=? AND updated_at=?")
        .bind(actor.userId, row.subject, timestamp).run();
    }
    throw new RequestError(409, "DRIVE_CONNECTION_CHANGED", "Connection changed. Try again.");
  }
  return { switched: switching && row.subject !== payload.sub, email: payload.email, storageQuota };
}

// A weekly operation can read many images from the same connection. Keep the access
// token within that request and re-check the authoritative credential on every read.
export type DriveTokenCache = Map<string, { credential: string; token: string; expires: number }>;
export async function driveAccess(env: DriveEnvironment, owner: string, subject?: string, cache?: DriveTokenCache) {
  const current = subject
    ? await env.DB.prepare("SELECT subject,credential,1 AS active FROM drive_connections WHERE user_id=? AND subject=? AND credential IS NOT NULL")
      .bind(owner, subject).first<{ subject: string; credential: string; active: number }>()
    : await env.DB.prepare("SELECT subject,credential,1 AS active FROM drive_connections WHERE user_id=? AND credential IS NOT NULL AND subject IS NOT NULL")
      .bind(owner).first<{ subject: string; credential: string; active: number }>();
  const historical = !current && subject
    ? await env.DB.prepare("SELECT subject,credential,0 AS active FROM drive_connection_history WHERE user_id=? AND subject=? AND credential IS NOT NULL")
      .bind(owner, subject).first<{ subject: string; credential: string; active: number }>()
    : null;
  const row = current ?? historical;
  if (!row) {
    if (!subject) throw new RequestError(409, "DRIVE_CONNECTION_REQUIRED", "Connect a Google Drive account from Accomplishment Reports.");
    throw new RequestError(409, "DRIVE_RECONNECT", "Reconnect the original Google Drive account or replace its unavailable images.");
  }
  const cacheKey = JSON.stringify([owner, row.subject]);
  const cached = cache?.get(cacheKey);
  if (cached && cached.credential === row.credential && cached.expires > Date.now()) {
    return { subject: row.subject, token: cached.token, active: Boolean(row.active) };
  }
  const refresh = await unseal(env, owner, row.subject, row.credential);
  const token = await exchange(env, { grant_type: "refresh_token", refresh_token: refresh }).catch(async error => {
    if (error instanceof RequestError && error.code === "DRIVE_RECONNECT") {
      await env.DB.batch([
        row.active
          ? env.DB.prepare("UPDATE drive_connections SET credential=NULL WHERE user_id=? AND subject=? AND credential=?").bind(owner, row.subject, row.credential)
          : env.DB.prepare("UPDATE drive_connection_history SET credential=NULL,updated_at=? WHERE user_id=? AND subject=? AND credential=?")
            .bind(new Date().toISOString(), owner, row.subject, row.credential),
        audit(env, owner, "DRIVE_RECONNECT_REQUIRED"),
      ]);
    }
    throw error;
  });
  cache?.set(cacheKey, { credential: row.credential, token: token.access_token!, expires: Date.now() + 60000 });
  return { subject: row.subject, token: token.access_token!, active: Boolean(row.active) };
}

export async function hasActiveDriveConnection(env: Pick<DriveEnvironment, "DB">, owner: string) {
  const row = await env.DB.prepare("SELECT 1 FROM drive_connections WHERE user_id=? AND subject IS NOT NULL AND credential IS NOT NULL")
    .bind(owner).first();
  return Boolean(row);
}

function audit(env: DriveEnvironment, user: string, action: string) {
  return env.DB.prepare(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata,created_at)
    SELECT ?,?,?,'DRIVE_CONNECTION',?,'{}',? WHERE changes()=1`)
    .bind(crypto.randomUUID(), user, action, user, new Date().toISOString());
}

export async function disconnectDrive(env: DriveEnvironment, owner: string) {
  const row = await env.DB.prepare("SELECT credential,subject FROM drive_connections WHERE user_id=?")
    .bind(owner).first<{ credential: string | null; subject: string | null }>();
  if (!row) return { revoked: true };
  const historical = await env.DB.prepare("SELECT subject,credential FROM drive_connection_history WHERE user_id=?")
    .bind(owner).all<{ subject: string; credential: string | null }>();
  const operation = random();
  const [changed] = await env.DB.batch([
    env.DB.prepare(`UPDATE drive_connections SET credential=NULL,subject=NULL,email=NULL,challenge=?,verifier=NULL,session_id='disconnecting',expires=?,switching=0
      WHERE user_id=? AND credential IS ? AND (session_id IS NOT 'disconnecting' OR expires <= ?)`)
      .bind(operation, Date.now()+30000, owner, row.credential, Date.now()),
    audit(env, owner, "DRIVE_DISCONNECTED"),
    env.DB.prepare("UPDATE drive_connection_history SET credential=NULL,updated_at=? WHERE user_id=?")
      .bind(new Date().toISOString(), owner),
  ]);
  if (!changed.meta.changes) throw new RequestError(409, "DRIVE_CONNECTION_CHANGED", "Refresh settings and try again.");
  let revoked = true;
  try {
    for (const account of [{ subject: row.subject, credential: row.credential }, ...historical.results]) {
      if (!account.subject || !account.credential) continue;
      try {
        const token = await unseal(env, owner, account.subject, account.credential);
        const response = await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          body: new URLSearchParams({ token }),
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) revoked = false;
      } catch {
        revoked = false;
      }
    }
    return { revoked };
  } finally {
    await env.DB.prepare("UPDATE drive_connections SET challenge=NULL,session_id=NULL,expires=NULL WHERE user_id=? AND challenge=?")
      .bind(owner, operation).run();
  }
}
