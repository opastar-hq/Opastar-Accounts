import crypto from 'node:crypto';

let cachedArgon2Module: typeof import('argon2') | null = null;

async function getArgon2(): Promise<typeof import('argon2')> {
  if (!cachedArgon2Module) {
    const imported = await import('argon2');
    const resolved = (imported as { default?: typeof import('argon2') }).default ?? imported;
    cachedArgon2Module = resolved;
  }
  return cachedArgon2Module;
}

export interface EncryptionKeyRingConfig {
  currentVersion: string;
  keysHexByVersion: Record<string, string>;
}

export interface Ed25519OidcKeyMaterial {
  kid: string;
  algorithm: 'EdDSA';
  publicJwk: {
    kty: 'OKP';
    crv: 'Ed25519';
    x: string;
    kid: string;
    alg: 'EdDSA';
    use: 'sig';
  };
  privateKeyPem: string;
}

export interface VerifiedJwtResult {
  header: {
    alg: string;
    typ?: string;
    kid?: string;
  };
  payload: Record<string, unknown>;
}

const ARGON2ID_BASE_OPTIONS = {
  memoryCost: 65_536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
} as const;

const ENCRYPTED_PREFIX = 'enc';
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

function decodeHexKey(hexKey: string, label: string): Buffer {
  const clean = hexKey.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error(`${label} must be a 64-character hex string (256-bit AES key).`);
  }
  return Buffer.from(clean, 'hex');
}

/**
 * Versioned AES-256-GCM authenticated encryption for OIDC private signing keys and TOTP secrets.
 * Ciphertext format: `enc:<version>:<iv_b64url>:<tag_b64url>:<ciphertext_b64url>`.
 */
export class VersionedAesGcmEncryptor {
  private readonly currentVersion: string;
  private readonly keys = new Map<string, Buffer>();

  constructor(config: EncryptionKeyRingConfig) {
    const version = config.currentVersion.trim();
    if (!/^[a-zA-Z0-9_-]{1,16}$/.test(version)) {
      throw new Error('Encryption key version must match ^[a-zA-Z0-9_-]{1,16}$.');
    }

    for (const [ver, hex] of Object.entries(config.keysHexByVersion)) {
      if (!/^[a-zA-Z0-9_-]{1,16}$/.test(ver)) {
        throw new Error(`Invalid encryption key version "${ver}".`);
      }
      this.keys.set(ver, decodeHexKey(hex, `KEY_ENCRYPTION_KEYS[${ver}]`));
    }

    if (!this.keys.has(version)) {
      throw new Error(`Active encryption key version "${version}" is missing from key ring.`);
    }
    this.currentVersion = version;
  }

  getCurrentVersion(): string {
    return this.currentVersion;
  }

  encrypt(plaintext: string, aad?: string): string {
    const key = this.keys.get(this.currentVersion);
    if (!key) {
      throw new Error('Active encryption key is unavailable.');
    }

    const iv = crypto.randomBytes(GCM_IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
      authTagLength: GCM_TAG_BYTES,
    });
    if (aad) {
      cipher.setAAD(Buffer.from(aad, 'utf8'));
    }

    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return [
      ENCRYPTED_PREFIX,
      this.currentVersion,
      toBase64Url(iv),
      toBase64Url(tag),
      toBase64Url(ciphertext),
    ].join(':');
  }

  decrypt(encoded: string, aad?: string): string {
    const parts = encoded.split(':');
    if (parts.length !== 5 || parts[0] !== ENCRYPTED_PREFIX) {
      throw new Error('Unsupported encrypted payload format.');
    }

    const [, version, ivB64, tagB64, ctB64] = parts;
    const key = this.keys.get(version);
    if (!key) {
      throw new Error(`Unknown encryption key version "${version}".`);
    }

    const iv = fromBase64Url(ivB64);
    const tag = fromBase64Url(tagB64);
    const ciphertext = fromBase64Url(ctB64);

    if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
      throw new Error('Malformed AES-GCM envelope metadata.');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
      authTagLength: GCM_TAG_BYTES,
    });
    if (aad) {
      decipher.setAAD(Buffer.from(aad, 'utf8'));
    }
    decipher.setAuthTag(tag);

    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf8');
  }

  needsRotation(encoded: string): boolean {
    const parts = encoded.split(':');
    if (parts.length !== 5 || parts[0] !== ENCRYPTED_PREFIX) {
      return true;
    }
    return parts[1] !== this.currentVersion;
  }

  rotate(encoded: string, aad?: string): string {
    const plaintext = this.decrypt(encoded, aad);
    return this.encrypt(plaintext, aad);
  }
}

export async function hashPasswordArgon2id(password: string): Promise<string> {
  if (!password) {
    throw new Error('Password or secret cannot be empty.');
  }
  const argon2 = await getArgon2();
  return argon2.hash(password, {
    ...ARGON2ID_BASE_OPTIONS,
    type: argon2.argon2id,
  });
}

export async function verifyPasswordArgon2id(
  hash: string,
  candidate: string
): Promise<boolean> {
  if (!hash || !candidate) return false;
  try {
    const argon2 = await getArgon2();
    return await argon2.verify(hash, candidate);
  } catch {
    return false;
  }
}

export function hmacSha256Hex(secret: string | Buffer, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function timingSafeHexEqual(expectedHex: string, candidateHex: string): boolean {
  if (
    expectedHex.length !== candidateHex.length ||
    !/^[0-9a-f]+$/i.test(expectedHex) ||
    !/^[0-9a-f]+$/i.test(candidateHex)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex, 'hex'),
    Buffer.from(candidateHex, 'hex')
  );
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function computePkceS256Challenge(codeVerifier: string): string {
  return crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!codeVerifier || !expectedChallenge) return false;
  if (codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  const computed = computePkceS256Challenge(codeVerifier);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(expectedChallenge, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Generates an Ed25519 key pair for OIDC `EdDSA` signing with a canonical `kid`.
 */
export function generateEd25519OidcKeyPair(kid?: string): Ed25519OidcKeyMaterial {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const exportedPub = publicKey.export({ format: 'jwk' }) as {
    kty: 'OKP';
    crv: 'Ed25519';
    x: string;
  };
  const resolvedKid =
    kid?.trim() || `ed25519-${crypto.randomBytes(8).toString('hex')}`;

  return {
    kid: resolvedKid,
    algorithm: 'EdDSA',
    publicJwk: {
      kty: 'OKP',
      crv: 'Ed25519',
      x: exportedPub.x,
      kid: resolvedKid,
      alg: 'EdDSA',
      use: 'sig',
    },
    privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  };
}

export function signEdDsaJwt(params: {
  payload: Record<string, unknown>;
  privateKeyPem: string;
  kid: string;
}): string {
  const headerSegment = toBase64Url(
    JSON.stringify({
      alg: 'EdDSA',
      typ: 'JWT',
      kid: params.kid,
    })
  );
  const payloadSegment = toBase64Url(JSON.stringify(params.payload));
  const signingInput = `${headerSegment}.${payloadSegment}`;

  const privateKey = crypto.createPrivateKey(params.privateKeyPem);
  const signature = crypto.sign(null, Buffer.from(signingInput, 'ascii'), privateKey);

  return `${signingInput}.${toBase64Url(signature)}`;
}

export function verifyEdDsaJwt(params: {
  token: string;
  publicJwk: crypto.JsonWebKey & { kty: 'OKP'; crv: 'Ed25519'; x: string };
  expectedIssuer?: string;
  expectedAudience?: string;
  nowEpochSeconds?: number;
  ignoreExpiration?: boolean;
}): VerifiedJwtResult {
  const segments = params.token.split('.');
  if (segments.length !== 3) {
    throw new Error('Malformed JWT structure.');
  }

  const [headerSegment, payloadSegment, signatureSegment] = segments;
  const header = JSON.parse(fromBase64Url(headerSegment).toString('utf8')) as {
    alg?: string;
    typ?: string;
    kid?: string;
  };

  if (header.alg !== 'EdDSA') {
    throw new Error(`Unsupported JWT algorithm "${header.alg ?? 'unknown'}".`);
  }

  const publicKey = crypto.createPublicKey({
    key: params.publicJwk,
    format: 'jwk',
  });

  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = fromBase64Url(signatureSegment);
  const valid = crypto.verify(null, Buffer.from(signingInput, 'ascii'), publicKey, signature);
  if (!valid) {
    throw new Error('Invalid JWT signature.');
  }

  const payload = JSON.parse(
    fromBase64Url(payloadSegment).toString('utf8')
  ) as Record<string, unknown>;

  const now = params.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!params.ignoreExpiration && typeof payload.exp === 'number' && payload.exp <= now) {
    throw new Error('JWT has expired.');
  }
  if (typeof payload.nbf === 'number' && payload.nbf > now) {
    throw new Error('JWT is not yet valid.');
  }
  if (params.expectedIssuer && payload.iss !== params.expectedIssuer) {
    throw new Error('JWT issuer mismatch.');
  }
  if (params.expectedAudience) {
    const aud = payload.aud;
    const matches = Array.isArray(aud)
      ? aud.includes(params.expectedAudience)
      : aud === params.expectedAudience;
    if (!matches) {
      throw new Error('JWT audience mismatch.');
    }
  }

  return {
    header: {
      alg: header.alg,
      typ: header.typ,
      kid: header.kid,
    },
    payload,
  };
}
