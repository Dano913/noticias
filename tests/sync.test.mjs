import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYNC_API_BASE,
  decryptEnvelope,
  encryptPayload,
  isSyncEnvelope,
  pairSyncDevice,
  pullStateFromSync,
  pushStateToSync,
  syncApiGet,
  syncApiPut,
} from '../src/sync.js';

test('cifrado AES-GCM ida y vuelta sin exponer datos en claro', async () => {
  const payload = { schemaVersion: 1, items: [{ title: 'Secreto' }] };
  const env = await encryptPayload(payload, 'frase-secreta');
  assert.equal(isSyncEnvelope(env), true);
  assert.ok(!JSON.stringify(env).includes('Secreto'));
  assert.deepEqual(await decryptEnvelope(env, 'frase-secreta'), payload);
});

test('frase incorrecta o sobre manipulado falla', async () => {
  const env = await encryptPayload({ ok: true }, 'correcta');
  await assert.rejects(() => decryptEnvelope(env, 'incorrecta'), /incorrecta|corruptos/);
  const bytes = base64ToBytesForTest(env.data);
  bytes[0] = bytes[0] ^ 0xff;
  const tampered = { ...env, data: btoa(String.fromCharCode(...bytes)) };
  await assert.rejects(() => decryptEnvelope(tampered, 'correcta'), /incorrecta|corruptos/);
});

function base64ToBytesForTest(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

test('cliente API de pairing, GET, PUT y conflicto', async () => {
  const calls = [];
  const responses = [
    new Response(JSON.stringify({ ok: true, deviceId: 'dev_1', deviceName: 'PC', scopes: ['noticias'], token: 'tok' }), { status: 200 }),
    new Response(JSON.stringify({ app: 'noticias', version: 2, schemaVersion: 1, payload: { x: 1 } }), { status: 200 }),
    new Response(JSON.stringify({ ok: true, app: 'noticias', version: 3 }), { status: 200 }),
    new Response(JSON.stringify({ error: 'conflict', currentVersion: 3 }), { status: 409 }),
  ];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    const next = responses.shift();
    if (!next) throw new Error('sin respuesta');
    return next;
  };
  try {
    const paired = await pairSyncDevice('ABCD-EFGH-JKLM', 'PC');
    assert.equal(paired.ok, true);
    assert.equal(paired.token, 'tok');
    assert.equal(calls[0].url, `${SYNC_API_BASE}/auth/pair`);
    assert.deepEqual(JSON.parse(String(calls[0].opts.body)), { code: 'ABCD-EFGH-JKLM', deviceName: 'PC' });

    const got = await syncApiGet('tok', 'noticias');
    assert.equal(got.ok, true);
    assert.equal(got.version, 2);
    assert.equal(calls[1].opts.headers.Authorization, 'Bearer tok');

    const put = await syncApiPut('tok', 'noticias', 1, { x: 2 }, 2);
    assert.equal(put.ok, true);
    assert.equal(put.version, 3);
    assert.deepEqual(JSON.parse(String(calls[2].opts.body)), { schemaVersion: 1, payload: { x: 2 }, baseVersion: 2 });

    const conflict = await syncApiPut('tok', 'noticias', 1, { x: 2 }, 1);
    assert.equal(conflict.ok, false);
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.currentVersion, 3);
  } finally {
    globalThis.fetch = original;
  }
});

test('pushStateToSync y pullStateFromSync cifran y descifran el estado', async () => {
  const original = globalThis.fetch;
  let sentBody = null;
  globalThis.fetch = async (url, opts = {}) => {
    if (opts.method === 'PUT') {
      sentBody = JSON.parse(String(opts.body));
      return new Response(JSON.stringify({ ok: true, app: 'noticias', version: 1 }), { status: 200 });
    }
    return new Response(
      JSON.stringify({ app: 'noticias', version: 1, schemaVersion: 1, payload: sentBody.payload }),
      { status: 200 }
    );
  };
  try {
    const push = await pushStateToSync({
      app: 'noticias',
      token: 'tok',
      state: { schemaVersion: 1, items: [{ title: 'N1' }] },
      passphrase: 'frase',
      baseVersion: 0,
    });
    assert.equal(push.ok, true);
    assert.equal(sentBody.baseVersion, 0);
    assert.ok(!JSON.stringify(sentBody.payload).includes('N1'));

    const pull = await pullStateFromSync({ app: 'noticias', token: 'tok', passphrase: 'frase' });
    assert.equal(pull.ok, true);
    assert.equal(pull.state.items[0].title, 'N1');
    assert.equal(pull.state.schemaVersion, 1);
  } finally {
    globalThis.fetch = original;
  }
});
