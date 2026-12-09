import { AesSecretCipherAdapter } from 'src/context/ai/infrastructure/crypto/aes-secret-cipher.adapter';

function configWith(secret: string) {
  return {
    get: (key: string) => (key === 'TOKEN_ENCRYPTION_KEY' ? secret : undefined),
  } as any;
}

describe('AesSecretCipherAdapter', () => {
  it('roundtrips a secret and keeps only the last four characters', () => {
    const cipher = new AesSecretCipherAdapter(configWith('test-secret'));
    const encrypted = cipher.encrypt('sk-live-1234');

    expect(encrypted.last4).toBe('1234');
    expect(encrypted.ciphertext).not.toContain('sk-live');
    expect(cipher.decrypt(encrypted)).toBe('sk-live-1234');
  });

  it('fails to decrypt with a different key', () => {
    const cipher = new AesSecretCipherAdapter(configWith('test-secret'));
    const other = new AesSecretCipherAdapter(configWith('other-secret'));
    const encrypted = cipher.encrypt('sk-live-1234');

    expect(() => other.decrypt(encrypted)).toThrow();
  });

  it('requires TOKEN_ENCRYPTION_KEY when encrypting', () => {
    const cipher = new AesSecretCipherAdapter({
      get: () => undefined,
    } as any);

    expect(() => cipher.encrypt('sk-live-1234')).toThrow(
      'TOKEN_ENCRYPTION_KEY',
    );
  });
});
