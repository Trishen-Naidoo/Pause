import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import firebaseConfig from './shared/firebase-applet-config.json' with { type: 'json' };
import { createProviders } from './server/ai.ts';
import { createApp } from './server/app.ts';
import { createFirebaseVerifier } from './server/auth.ts';
import { createBankProvider } from './server/bank.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

// Load .env from the project root in dev (tsx server.ts) and in the bundle (node build/server.mjs)
dotenv.config({ path: [path.resolve('.env'), path.resolve(currentDir, '../.env')], quiet: true });

// The bundle always runs in production mode; source files need NODE_ENV=production.
const isBundle = import.meta.url.endsWith('.mjs');
if (isBundle) process.env.NODE_ENV = 'production';
const publicDir = path.resolve(currentDir, isBundle ? '../dist' : 'dist');

const PORT = Number(process.env.PORT) || 3000;

async function start(): Promise<void> {
  const providers = createProviders(process.env);
  if (providers.length === 0) {
    console.warn('No AI keys are set, so AI features are off. See .env.example.');
  }
  const app = createApp({
    verifyToken: createFirebaseVerifier(firebaseConfig.projectId),
    providers,
    bank: createBankProvider(process.env),
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.info(`PAUSE server listening on port ${PORT}`);
  });
}

start().catch((err: unknown) => {
  console.error('Failed to start PAUSE server:', err);
  process.exit(1);
});
