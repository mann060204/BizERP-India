import { decryptSecret, encryptSecret } from './secretCrypto';

describe('secretCrypto AES-256-GCM helper', () => {
  const prevSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-bizerp-jwt-secret-key-987654';
  });

  afterAll(() => {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  it('encrypts and decrypts SMTP secrets symmetrically', () => {
    const raw = 'abcd efgh ijkl mnop';
    const enc = encryptSecret(raw);
    expect(enc).toBeTruthy();
    expect(enc).not.toContain('abcd');
    expect(enc.split('.')).toHaveLength(3);
    expect(decryptSecret(enc)).toBe(raw);
  });

  it('returns empty string for empty or tampered ciphertexts', () => {
    expect(encryptSecret('')).toBe('');
    expect(decryptSecret('')).toBe('');
    expect(decryptSecret('invalid.format')).toBe('');
    const enc = encryptSecret('my-app-password');
    const [iv, tag, body] = enc.split('.');
    const tampered = `${iv}.${tag}.${body.slice(0, -2)}AA`;
    expect(decryptSecret(tampered)).toBe('');
  });
});
