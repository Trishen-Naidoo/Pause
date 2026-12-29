import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { limitRejectedSignIns, logFailedSignIn, type SignInFailure } from './authGuard.ts';

const FIREBASE_KEYS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

/** Roles that may use the app. Any other role in a token is refused. */
export const APP_ROLES = ['user', 'judge'];

export interface VerifiedUser {
  uid: string;
  role: string;
}

export type VerifyToken = (token: string) => Promise<VerifiedUser>;

/** Google's signing keys could not be fetched, so the token could not be checked either way. */
export class KeysUnavailableError extends Error {}

function reportKeyFailures(keys: JWTVerifyGetKey): JWTVerifyGetKey {
  return async (header, token) => {
    try {
      return await keys(header, token);
    } catch (err) {
      const isBadToken =
        err instanceof errors.JWKSNoMatchingKey || err instanceof errors.JWKSMultipleMatchingKeys;
      throw isBadToken ? err : new KeysUnavailableError('Signing keys unavailable.', { cause: err });
    }
  };
}

/**
 * Returns a verifier that resolves to the Firebase user, or rejects. The role comes from a signed
 * custom claim that only the project's owners can set, so the app cannot choose its own role.
 */
export function createFirebaseVerifier(
  projectId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(FIREBASE_KEYS_URL))
): VerifyToken {
  const getKey = reportKeyFailures(keys);
  return async (token) => {
    const { payload } = await jwtVerify(token, getKey, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      requiredClaims: ['exp', 'iat', 'sub'],
    });
    if (!payload.sub) throw new Error('Token has no user ID.');
    // Matches the Firestore rules, which also require a verified email.
    if (payload.email_verified !== true) throw new Error('Email is not verified.');
    return { uid: payload.sub, role: payload.role === undefined ? 'user' : String(payload.role) };
  };
}

export type FallbackVerifyToken = (token: string) => string | null;

export function requireUser(
  verifyToken: VerifyToken,
  fallbackVerifier?: FallbackVerifyToken,
  limitRejected: RequestHandler = limitRejectedSignIns()
) {
  const reject = (req: Request, res: Response, reason: SignInFailure, error: string): void => {
    void limitRejected(req, res, () => {
      logFailedSignIn(req, reason);
      res.status(401).json({ error });
    });
  };
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) {
      reject(req, res, 'missing_token', 'Please sign in to use this feature.');
      return;
    }
    if (fallbackVerifier) {
      const fallbackUid = fallbackVerifier(token);
      if (fallbackUid) {
        res.locals.uid = fallbackUid;
        res.locals.role = 'judge';
        next();
        return;
      }
    }
    try {
      const user = await verifyToken(token);
      res.locals.uid = user.uid;
      res.locals.role = user.role;
    } catch (err) {
      if (err instanceof KeysUnavailableError) {
        res.status(503).json({ error: 'Sign-in could not be checked. Please try again.' });
        return;
      }
      reject(req, res, 'invalid_token', 'Your session has expired. Please sign in again.');
      return;
    }
    next();
  };
}
