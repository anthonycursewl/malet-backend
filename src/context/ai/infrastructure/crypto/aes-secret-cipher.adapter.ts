import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'crypto';
import type { EncryptedSecret } from 'src/context/ai/domain/types';
import type { SecretCipherPort } from 'src/context/ai/domain/ports/out/secret-cipher.port';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KDF_SALT = 'malet-ai-provider-keys-v1';

/**
 * AES-256-GCM para API keys BYOK. La clave se deriva de
 * `TOKEN_ENCRYPTION_KEY`; el valor en claro nunca se persiste.
 */
@Injectable()
export class AesSecretCipherAdapter implements SecretCipherPort {
  private readonly key: Buffer | null;

  constructor(configService: ConfigService) {
    const secret = configService.get<string>('TOKEN_ENCRYPTION_KEY');
    this.key = secret ? scryptSync(secret, KDF_SALT, 32) : null;
  }

  encrypt(plain: string): EncryptedSecret {
    const key = this.requireKey();
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();

    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      last4: plain.slice(-4),
    };
  }

  decrypt(secret: EncryptedSecret): string {
    const key = this.requireKey();
    const decipher = createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(secret.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(secret.tag, 'base64'));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(secret.ciphertext, 'base64')),
      decipher.final(),
    ]);

    return plaintext.toString('utf8');
  }

  private requireKey(): Buffer {
    if (!this.key) {
      throw new Error(
        'TOKEN_ENCRYPTION_KEY is required to store provider API keys.',
      );
    }
    return this.key;
  }
}
