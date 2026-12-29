import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { describe, test, type TestContext } from 'node:test';
import express, { type Express } from 'express';
import { APP_ROLES, requireUser } from './auth.ts';
import { limitRejectedSignIns, limitSignInAttempts, logFailedSignIn, requireRole } from './authGuard.ts';
import { createBankRouter, createDemoBankProvider } from './bank.ts';
import { hideServerFiles } from './staticGuard.ts';

function captureLogs(t: TestContext): string[] {
  const lines: string[] = [];
  t.mock.method(console, 'warn', (line: string) => lines.push(line));
  return lines;
}

async function start(t: TestContext, app: Express) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address() as AddressInfo;
  return async (path: string, token?: string): Promise<number> => {
    const headers = { Connection: 'close', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    return (await fetch(`http://127.0.0.1:${port}${path}`, { headers })).status;
  };
}

/** Test tokens look like "ok-<role>". */
function makePrivateApp(limit?: number): Express {
  const app = express();
  const verify = async (token: string) => {
    if (!token.startsWith('ok-')) throw new Error('bad token');
    return { uid: 'alice', role: token.slice(3) };
  };
  const verifyJudge = (token: string) => (token === 'judge-token' ? 'judge-1' : null);
  app.use('/api', requireUser(verify, verifyJudge, limitRejectedSignIns(limit)), requireRole(...APP_ROLES));
  app.get('/api/one', (_req, res) => res.json({}));
  app.get('/api/two', (_req, res) => res.json({}));
  return app;
}

describe('roles', () => {
  test('are checked on every private route', async (t) => {
    const lines = captureLogs(t);
    const get = await start(t, makePrivateApp());
    for (const path of ['/api/one', '/api/two', '/api/not-a-route']) {
      const allowed = path === '/api/not-a-route' ? 404 : 200;
      assert.equal(await get(path), 401);
      assert.equal(await get(path, 'ok-user'), allowed);
      assert.equal(await get(path, 'judge-token'), allowed);
      assert.equal(await get(path, 'ok-suspended'), 403);
    }
    assert.ok(lines.some((line) => line.includes('role_not_allowed')));
  });

  test('refuse a request that was never verified', async (t) => {
    captureLogs(t);
    const app = express();
    app.get('/x', requireRole('user'), (_req, res) => res.json({}));
    assert.equal(await (await start(t, app))('/x'), 403);
  });
});

describe('sign-in limits', () => {
  test('stop repeated bad tokens but never block signed-in users on the same network', async (t) => {
    captureLogs(t);
    const get = await start(t, makePrivateApp(2));
    for (let i = 0; i < 5; i += 1) assert.equal(await get('/api/one', 'ok-user'), 200);
    assert.equal(await get('/api/one', 'bad'), 401);
    assert.equal(await get('/api/one', 'bad'), 401);
    assert.equal(await get('/api/one', 'bad'), 429);
    assert.equal(await get('/api/one'), 429);
    assert.equal(await get('/api/one', 'ok-user'), 200);
  });

  test('stop repeated tries at a sign-in route', async (t) => {
    const lines = captureLogs(t);
    const app = express();
    app.get('/login', limitSignInAttempts(1), (_req, res) => res.json({}));
    const get = await start(t, app);
    assert.equal(await get('/login'), 200);
    assert.equal(await get('/login'), 429);
    assert.match(lines[0], /too_many_attempts/);
  });
});

test('failed sign-in logs leave out tokens, query text and addresses', async (t) => {
  const lines = captureLogs(t);
  const app = express();
  app.get('/login', (req, res) => {
    logFailedSignIn(req, 'wrong_test_login');
    res.status(401).end();
  });
  await (await start(t, app))('/login?password=hunter2', 'secret-token');
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /hunter2|secret-token|127\.0\.0\.1/);
  const entry = JSON.parse(lines[0]) as Record<string, string>;
  assert.equal(entry.reason, 'wrong_test_login');
  assert.equal(entry.path, '/login');
  assert.match(entry.client, /^[0-9a-f]{12}$/);
});

test('bank access can only read', () => {
  const provider = createDemoBankProvider();
  assert.deepEqual(Object.keys(provider).sort(), ['getTransactions', 'institutions']);
  const routes = createBankRouter(provider).stack.flatMap((layer) => (layer.route ? [layer.route.path] : []));
  assert.deepEqual(routes, ['/institutions', '/transactions']);
});

test('the server’s own code cannot be downloaded', async (t) => {
  const app = express();
  app.use(hideServerFiles, (_req, res) => res.json({}));
  const get = await start(t, app);
  for (const path of ['/server.mjs', '/SERVER.mjs', '/%73erver.mjs', '//server.mjs', '/server.mjs.map']) {
    assert.equal(await get(path), 404, path);
  }
  assert.equal(await get('/%E0%A4%A'), 400);
  assert.equal(await get('/assets/index.js'), 200);
});
