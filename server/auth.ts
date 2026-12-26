import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

const FIREBASE_KEYS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export type VerifyToken = (token: string) => Promise<string>;

/** Returns a verifier that resolves to the Firebase user ID, or rejects. */
export function createFirebaseVerifier(
  projectId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(FIREBASE_KEYS_URL))
): VerifyToken {
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      requiredClaims: ['exp', 'iat', 'sub'],
    });
    if (!payload.sub) throw new Error('Token has no user ID.');
    // Matches the Firestore rules, which also require a verified email.
    if (payload.email_verified !== true) throw new Error('Email is not verified.');
    return payload.sub;
  };
}

export function requireUser(verifyToken: VerifyToken) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) {
      res.status(401).json({ error: 'Please sign in to use this feature.' });
      return;
    }
    try {
      res.locals.uid = await verifyToken(token);
    } catch {
      res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
      return;
    }
    next();
  };
}
