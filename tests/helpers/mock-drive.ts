import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, vi } from "vitest";
import type { AuthenticatedActor } from "../../src/server/auth/session";
import { startDrive, finishDrive } from "../../src/server/drive/connection";

const signingKeyPair = generateKeyPair("RS256", { extractable: true });

export async function connectMockDrive(database: D1Database, actor: AuthenticatedActor) {
  const env = {
    DB: database, APP_ENV: "local", GOOGLE_DRIVE_ENABLED: "true", GOOGLE_DRIVE_CLIENT_ID: "drive-fixture",
    GOOGLE_DRIVE_CLIENT_SECRET: "fixture-secret", GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString("base64url"),
    GOOGLE_DRIVE_REDIRECT_URI: "http://localhost:5173/api/v1/intern/drive/callback"
  };
  const { publicKey, privateKey } = await signingKeyPair;
  let authorization: URL;
  let jwt = "";
  let storageQuota: { limit: string; usage: string } | null = { limit: "1000000", usage: "1000" };
  const files = new Map<string, Record<string, unknown>>();
  const media = new Map<string, Uint8Array<ArrayBuffer>>();
  const originalFetch = globalThis.fetch;
  async function authorizeAccount(subject: string, email: string, switchAccount = false) {
    authorization = new URL((await startDrive(env, actor, "http://localhost:5173", switchAccount)).url);
    const state = authorization.searchParams.get("state")!;
    jwt = await new SignJWT({ email, email_verified: true, nonce: state })
      .setProtectedHeader({ alg: "RS256", kid: "fixture" }).setSubject(subject)
      .setIssuer("https://accounts.google.com").setAudience(env.GOOGLE_DRIVE_CLIENT_ID).setExpirationTime("5m").sign(privateKey);
    const callback = new URL(env.GOOGLE_DRIVE_REDIRECT_URI + "?code=test&state=" + state);
    await expect(finishDrive(env, { ...actor, sessionId: "different" }, callback)).rejects.toMatchObject({ code: "DRIVE_CANCELLED" });
    const result = await finishDrive(env, actor, callback);
    await expect(finishDrive(env, actor, callback)).rejects.toMatchObject({ code: "DRIVE_CANCELLED" });
    return result;
  }
  const provider = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (!["www.googleapis.com", "oauth2.googleapis.com"].includes(url.hostname)) return originalFetch(input, init);
    if (url.pathname.endsWith("/certs")) return Response.json({ keys: [{ ...await exportJWK(publicKey), kid: "fixture", alg: "RS256" }] });
    if (url.pathname.endsWith("/revoke")) return new Response();
    if (url.pathname.endsWith("/token")) {
      expect(init?.redirect).toBe("manual");
      const body = init?.body as URLSearchParams;
      if (body.get("grant_type") === "refresh_token") {
        expect(body.get("refresh_token")).toBe("test-refresh-token");
        return Response.json({ access_token: "test-access-token" });
      }
      const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.get("code_verifier")!))).toString("base64url");
      expect(challenge).toBe(authorization.searchParams.get("code_challenge"));
      return Response.json({ id_token: jwt, access_token: "test-access-token", scope: authorization.searchParams.get("scope"), refresh_token: "test-refresh-token" });
    }
    expect(init?.redirect).toBe("manual");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-access-token");
    if (url.pathname.endsWith("/about")) return Response.json({ storageQuota });
    if (url.pathname.endsWith("/generateIds")) return Response.json({ ids: Array.from({ length: Number(url.searchParams.get("count")) }, () => crypto.randomUUID()) });
    if (url.pathname.startsWith("/upload/")) {
      const data = Buffer.from(await (init!.body as Blob).arrayBuffer());
      const line = data.indexOf("\r\n");
      const boundary = data.subarray(0, line);
      const jsonStart = data.indexOf("\r\n\r\n") + 4;
      const jsonEnd = data.indexOf(boundary, jsonStart) - 2;
      const meta = JSON.parse(data.subarray(jsonStart, jsonEnd).toString("utf8"));
      if (files.has(meta.id)) return new Response(null, { status: 409 });
      const imageStart = data.indexOf("\r\n\r\n", jsonEnd) + 4;
      const bytes = Uint8Array.from(data.subarray(imageStart, data.indexOf(boundary, imageStart) - 2));
      media.set(meta.id, bytes);
      files.set(meta.id, { ...meta, ownedByMe: true, shared: false, trashed: false, size: String(bytes.length), sha256Checksum: Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex") });
      return Response.json({ id: meta.id });
    }
    if (init?.method === "POST") {
      const meta = JSON.parse(String(init.body));
      files.set(meta.id, { ...meta, ownedByMe: true, shared: false, trashed: false });
      return Response.json(files.get(meta.id));
    }
    const id = url.pathname.split("/").at(-1)!;
    if (!files.has(id)) return new Response(null, { status: 404 });
    if (url.searchParams.get("alt") === "media") return new Response(media.get(id));
    return Response.json(files.get(id));
  });
  await authorizeAccount("fixture-subject", "test@example.invalid");
  const stored = await database.prepare("SELECT credential FROM drive_connections WHERE user_id=?").bind(actor.userId).first<string>("credential");
  expect(stored).toMatch(/^v1\./);
  expect(stored).not.toContain("test-refresh-token");
  return {
    env,
    files,
    media,
    authorizeAccount,
    setStorageQuota(limit: string | null, usage: string | null) {
      storageQuota = limit === null || usage === null ? null : { limit, usage };
    },
    restore: () => provider.mockRestore(),
  };
}
