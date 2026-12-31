// Cliente de sincronización Personal OS para apps nuevas (sin dependencias).
// Usa WebCrypto (AES-GCM + PBKDF2), pairing de un solo uso y API versionada.

export const SYNC_API_BASE = 'https://cachyos-dano.taildff672.ts.net:11443';
export const SYNC_SCHEMA_VERSION = 1;
export const SYNC_ENVELOPE_FORMAT = 'pos-sync';
export const SYNC_ENVELOPE_VERSION = 1;
export const PBKDF2_ITERATIONS = 210_000;
export const SESSION_KEYS = {
  syncToken: 'pos_sync_token',
  syncPassphrase: 'pos_sync_passphrase',
};

export function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function assertPassphrase(passphrase) {
  if (!passphrase || !passphrase.trim()) {
    throw new Error('La frase de cifrado no puede estar vacía.');
  }
}

async function deriveKey(passphrase, salt, iterations) {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isSyncEnvelope(value) {
  if (!value || typeof value !== 'object') return false;
  if (
    value.format !== SYNC_ENVELOPE_FORMAT ||
    value.v !== SYNC_ENVELOPE_VERSION ||
    value.alg !== 'AES-GCM' ||
    typeof value.iv !== 'string' ||
    typeof value.data !== 'string' ||
    !value.kdf ||
    typeof value.kdf !== 'object'
  ) {
    return false;
  }
  const kdf = value.kdf;
  return (
    kdf.name === 'PBKDF2' &&
    kdf.hash === 'SHA-256' &&
    typeof kdf.iterations === 'number' &&
    typeof kdf.salt === 'string'
  );
}

export async function encryptPayload(value, passphrase, iterations = PBKDF2_ITERATIONS) {
  assertPassphrase(passphrase);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    format: SYNC_ENVELOPE_FORMAT,
    v: SYNC_ENVELOPE_VERSION,
    schemaVersion: SYNC_SCHEMA_VERSION,
    alg: 'AES-GCM',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: bytesToBase64(salt),
    },
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptEnvelope(envelope, passphrase) {
  assertPassphrase(passphrase);
  if (!isSyncEnvelope(envelope)) throw new Error('Sobre cifrado no válido.');
  if (envelope.schemaVersion !== SYNC_SCHEMA_VERSION) {
    throw new Error(`Versión de esquema no soportada: ${String(envelope.schemaVersion)}.`);
  }
  const { iterations, salt } = envelope.kdf;
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) {
    throw new Error('Parámetros KDF no válidos.');
  }
  try {
    const key = await deriveKey(passphrase, base64ToBytes(salt), iterations);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
      key,
      base64ToBytes(envelope.data)
    );
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error('Frase de cifrado incorrecta o datos corruptos.');
  }
}

export async function decryptRemoteJson(content, passphrase) {
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('El contenido remoto no es JSON válido.');
  }
  if (isSyncEnvelope(parsed)) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('Falta la frase de cifrado para descifrar los datos remotos.');
    }
    const data = await decryptEnvelope(parsed, passphrase);
    return { data, encrypted: true };
  }
  return { data: parsed, encrypted: false };
}

export async function pairSyncDevice(code, deviceName, baseUrl = SYNC_API_BASE) {
  try {
    const res = await fetch(`${baseUrl}/auth/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: String(code || '').trim(),
        ...(deviceName && deviceName.trim() ? { deviceName: deviceName.trim() } : {}),
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        error: data && typeof data.message === 'string' ? data.message : `Error al emparejar (${res.status}).`,
      };
    }
    if (!data || typeof data.token !== 'string' || typeof data.deviceId !== 'string') {
      return { ok: false, error: 'Respuesta de emparejamiento no válida.' };
    }
    return {
      ok: true,
      token: data.token,
      deviceId: data.deviceId,
      deviceName: typeof data.deviceName === 'string' ? data.deviceName : '',
      scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
    };
  } catch {
    return { ok: false, error: 'Sin conexión con el servicio de sincronización.' };
  }
}

export async function syncApiGet(token, app, baseUrl = SYNC_API_BASE) {
  if (!token || !token.trim()) {
    return { ok: false, unauthorized: true, error: 'Empareja este dispositivo para sincronizar.' };
  }
  try {
    const res = await fetch(`${baseUrl}/sync/${encodeURIComponent(app)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token.trim()}` },
      cache: 'no-store',
    });
    if (res.status === 404) return { ok: true, notFound: true };
    const data = await res.json().catch(() => null);
    if (res.status === 401) {
      return { ok: false, unauthorized: true, error: 'Token de dispositivo inválido o revocado.' };
    }
    if (res.status === 403) {
      return { ok: false, forbidden: true, error: 'El dispositivo no tiene permiso para esta app.' };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data && typeof data.message === 'string' ? data.message : `Error del servicio (${res.status}).`,
      };
    }
    if (!data || typeof data.version !== 'number' || typeof data.schemaVersion !== 'number' || !('payload' in data)) {
      return { ok: false, error: 'Respuesta del servicio de sincronización no válida.' };
    }
    return {
      ok: true,
      version: data.version,
      schemaVersion: data.schemaVersion,
      payload: data.payload,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    };
  } catch {
    return { ok: false, error: 'Sin conexión con el servicio de sincronización.' };
  }
}

export async function syncApiPut(token, app, schemaVersion, payload, baseVersion, baseUrl = SYNC_API_BASE) {
  if (!token || !token.trim()) {
    return { ok: false, unauthorized: true, error: 'Empareja este dispositivo para sincronizar.' };
  }
  const body = { schemaVersion, payload };
  if (typeof baseVersion === 'number') body.baseVersion = baseVersion;
  try {
    const res = await fetch(`${baseUrl}/sync/${encodeURIComponent(app)}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 409) {
      return {
        ok: false,
        conflict: true,
        currentVersion: data && typeof data.currentVersion === 'number' ? data.currentVersion : undefined,
        error: 'Conflicto de versión: otro dispositivo actualizó los datos.',
      };
    }
    if (res.status === 401) {
      return { ok: false, unauthorized: true, error: 'Token de dispositivo inválido o revocado.' };
    }
    if (res.status === 403) {
      return { ok: false, forbidden: true, error: 'El dispositivo no tiene permiso de escritura.' };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data && typeof data.message === 'string' ? data.message : `Error al guardar (${res.status}).`,
      };
    }
    return {
      ok: true,
      version: data && typeof data.version === 'number' ? data.version : undefined,
      updatedAt: data && typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    };
  } catch {
    return { ok: false, error: 'Sin conexión con el servicio de sincronización.' };
  }
}

export async function pushStateToSync({ app, token, state, passphrase, baseVersion, baseUrl = SYNC_API_BASE }) {
  try {
    const payload = await encryptPayload({ schemaVersion: SYNC_SCHEMA_VERSION, ...state }, passphrase);
    return await syncApiPut(token, app, SYNC_SCHEMA_VERSION, payload, baseVersion, baseUrl);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo cifrar el contenido.' };
  }
}

export async function pullStateFromSync({ app, token, passphrase, baseUrl = SYNC_API_BASE }) {
  const res = await syncApiGet(token, app, baseUrl);
  if (!res.ok) return res;
  if (res.notFound) return { ok: true, notFound: true, version: 0 };
  try {
    const parsed = await decryptRemoteJson(JSON.stringify(res.payload), passphrase);
    const data = parsed.data;
    if (!data || typeof data !== 'object' || data.schemaVersion !== SYNC_SCHEMA_VERSION) {
      return { ok: false, error: 'Versión de esquema no soportada.' };
    }
    return { ok: true, state: data, version: res.version, encrypted: parsed.encrypted };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudieron descifrar los datos.' };
  }
}

export function readSessionValue(key) {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

export function writeSessionValue(key, value) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}
