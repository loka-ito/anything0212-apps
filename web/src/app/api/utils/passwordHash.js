import argon2 from "argon2";

// Lock-in mitigation: keep hashing params fixed and in one place.
// Target: argon2id, mem 64MB, time 3, parallelism 4
export const PASSWORD_HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
};

export async function hashPassword(password) {
  const plain = String(password || "");
  return argon2.hash(plain, PASSWORD_HASH_OPTIONS);
}

export async function verifyPassword(hash, password) {
  try {
    const h = String(hash || "");
    const plain = String(password || "");
    if (!h || !plain) return false;
    return await argon2.verify(h, plain);
  } catch {
    return false;
  }
}
