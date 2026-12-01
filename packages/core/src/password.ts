/**
 * Cloudflare Workers-safe password hashing using native Web Crypto PBKDF2-SHA256.
 *
 * Uses 100,000 iterations (the maximum supported by Cloudflare workerd's native
 * C++ Web Crypto PBKDF2 engine), which runs in ~1ms and never hits Workers CPU limits
 * on either Free or Paid plans.
 */

const ALGORITHM = "pbkdf2_sha256";
const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await deriveKey(password, salt, ITERATIONS);
  return `${ALGORITHM}$${ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPassword(input: {
  hash: string;
  password: string;
}): Promise<boolean> {
  const parts = input.hash.split("$");
  if (parts.length !== 4 || parts[0] !== ALGORITHM) return false;
  const iterations = Number(parts[1]);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 10_000 ||
    iterations > 100_000
  ) {
    return false;
  }
  const saltBytes = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!saltBytes || !expected || expected.length !== HASH_BITS / 8) {
    return false;
  }
  const salt = new Uint8Array(saltBytes.length);
  salt.set(saltBytes);
  const derived = await deriveKey(input.password, salt, iterations);
  return timingSafeEqual(derived, expected);
}
