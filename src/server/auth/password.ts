// Deployed Cloudflare Workers reject WebCrypto PBKDF2 requests above 100,000 iterations.
const PBKDF2_ITERATIONS = 100_000;
const HASH_LENGTH_BITS = 256;
const DUMMY_SALT = new Uint8Array(16);
const DUMMY_HASH = new Uint8Array(HASH_LENGTH_BITS / 8);

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const hash = await crypto.subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt: new Uint8Array(salt).buffer,
      iterations: PBKDF2_ITERATIONS,
    }, key, HASH_LENGTH_BITS);
    return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(hash))}`;
  } catch (error) {
    console.error(JSON.stringify({
      event: "password_hash_failed",
      errorType: error instanceof Error ? error.name : "unknown",
    }));
    throw error;
  }
}

function fromHex(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function verifyPassword(password: string, encodedHash: string | null): Promise<boolean> {
  const [algorithm, iterationText, saltText, hashText, ...extra] = encodedHash?.split("$") ?? [];
  const iterations = Number(iterationText);
  const parsedSalt = fromHex(saltText ?? "");
  const parsedHash = fromHex(hashText ?? "");
  const validEncoding = algorithm === "pbkdf2-sha256"
    && extra.length === 0
    && Number.isInteger(iterations)
    && iterations >= 100_000
    && iterations <= 1_000_000
    && parsedSalt?.length === 16
    && parsedHash?.length === HASH_LENGTH_BITS / 8;
  const salt = validEncoding && parsedSalt ? parsedSalt : DUMMY_SALT;
  const expectedHash = validEncoding && parsedHash ? parsedHash : DUMMY_HASH;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: new Uint8Array(salt).buffer,
    iterations: validEncoding ? iterations : PBKDF2_ITERATIONS,
  }, key, HASH_LENGTH_BITS);
  return validEncoding && equalBytes(new Uint8Array(derived), expectedHash);
}
