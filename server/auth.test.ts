import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { createFirebaseVerifier, KeysUnavailableError, type VerifyToken } from './auth.ts';

const PROJECT = 'pause-test';
const ISSUER = `https://securetoken.google.com/${PROJECT}`;

describe('createFirebaseVerifier', () => {
  let privateKey: CryptoKey;
  let otherKey: CryptoKey;
  let verify: VerifyToken;

  before(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    otherKey = (await generateKeyPair('RS256')).privateKey;
    verify = createFirebaseVerifier(PROJECT, async () => pair.publicKey);
  });

  function sign({ key = privateKey, issuer = ISSUER, audience = PROJECT, expires = '1h', verified = true, claims = {} } = {}) {
    return new SignJWT({ email_verified: verified, ...claims })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('alice')
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(key);
  }

  test('accepts a valid token and returns the user ID and role', async () => {
    assert.deepEqual(await verify(await sign()), { uid: 'alice', role: 'user' });
    assert.deepEqual(await verify(await sign({ claims: { role: 'suspended' } })), { uid: 'alice', role: 'suspended' });
  });

  test('rejects tokens that are forged, expired or for another project', async () => {
    await assert.rejects(verify(await sign({ key: otherKey })));
    await assert.rejects(verify(await sign({ expires: '-1h' })));
    await assert.rejects(verify(await sign({ audience: 'other-project' })));
    await assert.rejects(verify(await sign({ issuer: 'https://example.com' })));
    await assert.rejects(verify('not-a-token'));
  });

  test('rejects users without a verified email', async () => {
    await assert.rejects(verify(await sign({ verified: false })));
  });

  test('reports a key download failure separately from a bad token', async () => {
    const offline = createFirebaseVerifier(PROJECT, async () => {
      throw new TypeError('fetch failed');
    });
    await assert.rejects(offline(await sign()), KeysUnavailableError);
  });
});
