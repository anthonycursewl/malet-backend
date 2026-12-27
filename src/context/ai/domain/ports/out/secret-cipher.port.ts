import type { EncryptedSecret } from 'src/context/ai/domain/types';

export const SECRET_CIPHER_PORT = Symbol('SECRET_CIPHER_PORT');

/** Cifra secretos en reposo (API keys BYOK). Nunca se guardan en claro. */
export interface SecretCipherPort {
  encrypt(plain: string): EncryptedSecret;
  decrypt(secret: EncryptedSecret): string;
}
