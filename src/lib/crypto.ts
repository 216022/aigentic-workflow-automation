import crypto from 'node:crypto';

let ephemeralKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  const envKey = process.env['CREDENTIALS_ENCRYPTION_KEY'];
  if (envKey && envKey.trim().length > 0) {
    return crypto.createHash('sha256').update(envKey.trim()).digest();
  }
  if (!ephemeralKey) {
    ephemeralKey = crypto.randomBytes(32);
    console.warn(
      'CREDENTIALS_ENCRYPTION_KEY is not set; using an ephemeral in-memory AES-256-GCM key for this process. Set CREDENTIALS_ENCRYPTION_KEY in Secrets for persistence across restarts.',
    );
  }
  return ephemeralKey;
}

export interface EncryptedPayload {
  encryptedData: string;
  iv: string;
  authTag: string;
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedData: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptSecret(payload: EncryptedPayload): string {
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedData, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '••••';
  if (trimmed.length <= 6) return '••••' + trimmed.slice(-2);
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-4)}`;
}

export function redactSensitiveFields(obj: unknown, secrets: string[] = []): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    let out = obj;
    for (const s of secrets) {
      if (s && s.length >= 6 && out.includes(s)) {
        out = out.split(s).join('[REDACTED]');
      }
    }
    return out;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => redactSensitiveFields(item, secrets));
  }
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (/^(api[_-]?key|authorization|password|secret|token|bearer|x-api-key)$/i.test(k)) {
        result[k] = '[REDACTED]';
      } else {
        result[k] = redactSensitiveFields(v, secrets);
      }
    }
    return result;
  }
  return obj;
}
