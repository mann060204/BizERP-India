import bcrypt from 'bcrypt';
import {
  hashPassword,
  isArgon2Hash,
  isBcryptHash,
  validatePasswordStrength,
  verifyPassword,
} from './password';

describe('Argon2id Password Hashing & Migration', () => {
  it('hashes passwords with Argon2id and unique random salts', async () => {
    const h1 = await hashPassword('BizERP#2026');
    const h2 = await hashPassword('BizERP#2026');
    expect(isArgon2Hash(h1)).toBe(true);
    expect(h1.startsWith('$argon2id$')).toBe(true);
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('BizERP#2026');
  });

  it('verifies Argon2id passwords accurately without requesting unnecessary upgrade', async () => {
    const hash = await hashPassword('StrongPass123');
    const good = await verifyPassword('StrongPass123', hash);
    const bad = await verifyPassword('WrongPass123', hash);
    expect(good.valid).toBe(true);
    expect(good.needsUpgrade).toBe(false);
    expect(bad.valid).toBe(false);
    expect(bad.needsUpgrade).toBe(false);
  });

  it('verifies legacy bcrypt hashes safely and flags needsUpgrade for migration', async () => {
    const legacyHash = await bcrypt.hash('LegacySecret9', 10);
    expect(isBcryptHash(legacyHash)).toBe(true);
    const ok = await verifyPassword('LegacySecret9', legacyHash);
    const fail = await verifyPassword('WrongSecret', legacyHash);
    expect(ok).toEqual({ valid: true, needsUpgrade: true });
    expect(fail).toEqual({ valid: false, needsUpgrade: false });
  });

  it('validates password strength rules cleanly', () => {
    expect(validatePasswordStrength('').valid).toBe(false);
    expect(validatePasswordStrength('short1').valid).toBe(false);
    expect(validatePasswordStrength('onlyletters').valid).toBe(false);
    expect(validatePasswordStrength('12345678').valid).toBe(false);
    expect(validatePasswordStrength('Secure2026').valid).toBe(true);
  });
});
