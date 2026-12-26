import argon2 from 'argon2';
import bcrypt from 'bcrypt';

export interface Argon2Params {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

/**
 * OWASP-recommended Argon2id baseline parameters (overridable via env vars).
 * Default: 19 MiB (19456 KiB), 2 iterations, 1 lane.
 */
export function getArgon2Options(): Argon2Params {
  const mem = parseInt(process.env.ARGON2_MEMORY_COST || '19456', 10);
  const time = parseInt(process.env.ARGON2_TIME_COST || '2', 10);
  const parallel = parseInt(process.env.ARGON2_PARALLELISM || '1', 10);
  return {
    memoryCost: Number.isFinite(mem) && mem >= 4096 ? mem : 19456,
    timeCost: Number.isFinite(time) && time >= 1 ? time : 2,
    parallelism: Number.isFinite(parallel) && parallel >= 1 ? parallel : 1,
  };
}

export function isArgon2Hash(hash: string): boolean {
  return typeof hash === 'string' && hash.startsWith('$argon2');
}

export function isBcryptHash(hash: string): boolean {
  return typeof hash === 'string' && /^\$2[aby]\$\d{2}\$/.test(hash);
}

/**
 * Validates password complexity for registration and password changes.
 * Existing users with older shorter passwords can still authenticate via login.
 */
export function validatePasswordStrength(password: unknown): { valid: boolean; message?: string } {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, message: 'Password is required' };
  }
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long' };
  }
  if (password.length > 128) {
    return { valid: false, message: 'Password must not exceed 128 characters' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must include at least one letter and one number' };
  }
  return { valid: true };
}

/**
 * Hashes a plaintext password using Argon2id with an automatic cryptographically random salt.
 */
export async function hashPassword(plaintext: string): Promise<string> {
  if (!plaintext || typeof plaintext !== 'string') {
    throw new Error('Password must be a non-empty string');
  }
  const opts = getArgon2Options();
  return argon2.hash(plaintext, {
    type: argon2.argon2id,
    memoryCost: opts.memoryCost,
    timeCost: opts.timeCost,
    parallelism: opts.parallelism,
  });
}

/**
 * Verifies a candidate password against an Argon2id or legacy bcrypt hash.
 * Never converts hashes directly; sets needsUpgrade=true for bcrypt or outdated Argon2 parameters.
 */
export async function verifyPassword(
  plaintext: string,
  storedHash: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!plaintext || !storedHash || typeof plaintext !== 'string' || typeof storedHash !== 'string') {
    return { valid: false, needsUpgrade: false };
  }

  try {
    if (isArgon2Hash(storedHash)) {
      const valid = await argon2.verify(storedHash, plaintext);
      if (!valid) return { valid: false, needsUpgrade: false };
      const opts = getArgon2Options();
      const needsUpgrade =
        !storedHash.startsWith('$argon2id$') ||
        argon2.needsRehash(storedHash, {
          memoryCost: opts.memoryCost,
          timeCost: opts.timeCost,
          parallelism: opts.parallelism,
        });
      return { valid: true, needsUpgrade };
    }

    if (isBcryptHash(storedHash)) {
      const valid = await bcrypt.compare(plaintext, storedHash);
      return { valid, needsUpgrade: valid };
    }
  } catch {
    return { valid: false, needsUpgrade: false };
  }

  return { valid: false, needsUpgrade: false };
}
