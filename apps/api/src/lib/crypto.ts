import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env';

/**
 * Field-level encryption for sensitive tokens (e.g. Paystack card authorization
 * codes, which can be used to charge a customer's card). AES-256-GCM with a
 * random IV per value. Format: v1.<iv>.<tag>.<ciphertext> (base64url).
 */
function key(): Buffer {
  if (env.DATA_ENCRYPTION_KEY) return Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
  // Development fallback only — production refuses to start without DATA_ENCRYPTION_KEY.
  return createHash('sha256').update(`solaris-dev-encryption:${env.JWT_ACCESS_SECRET}`).digest();
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function decrypt(token: string): string {
  const [version, iv, tag, data] = token.split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported ciphertext format');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
