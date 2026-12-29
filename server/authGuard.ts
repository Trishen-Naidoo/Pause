import { createHmac, randomBytes } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';

const FIFTEEN_MINUTES_MS = 15 * 60_000;
const LOG_KEY = randomBytes(32);

export type SignInFailure =
  | 'missing_token'
  | 'invalid_token'
  | 'wrong_test_login'
  | 'role_not_allowed'
  | 'too_many_attempts';

/** A scrambled form of the caller's address. It links attempts in the log without storing the address. */
function getClientRef(req: Request): string {
  return createHmac('sha256', LOG_KEY).update(req.ip ?? 'unknown').digest('hex').slice(0, 12);
}

/** Records a failed sign-in. Never logs usernames, passwords, tokens or full addresses. */
export function logFailedSignIn(req: Request, reason: SignInFailure): void {
  console.warn(
    JSON.stringify({
      event: 'sign_in_failed',
      reason,
      method: req.method,
      path: `${req.baseUrl}${req.path}`.slice(0, 80),
      client: getClientRef(req),
      time: new Date().toISOString(),
    })
  );
}

const tooManyAttempts: RequestHandler = (req, res) => {
  logFailedSignIn(req, 'too_many_attempts');
  res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
};

/** Limits every try at a sign-in route, by address. */
export function limitSignInAttempts(limit = 15): RequestHandler {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: tooManyAttempts,
  });
}

/**
 * Limits rejected sign-ins on private routes, by address. Run it only after a token is refused, so
 * people who are signed in are never blocked by someone else on the same network.
 */
export function limitRejectedSignIns(limit = 60): RequestHandler {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit,
    standardHeaders: false,
    legacyHeaders: false,
    handler: tooManyAttempts,
  });
}

/** Lets a request through only if its verified role is on the list. Must run after the sign-in check. */
export function requireRole(...allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (typeof res.locals.role === 'string' && allowed.includes(res.locals.role)) {
      next();
      return;
    }
    logFailedSignIn(req, 'role_not_allowed');
    res.status(403).json({ error: 'Your account cannot use this feature.' });
  };
}
