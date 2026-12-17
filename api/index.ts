import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApiApp } from '../server/createApp.ts';

let cachedApiApp: Express | null = null;

function getApiApp(): Express {
  if (!cachedApiApp) {
    cachedApiApp = createApiApp();
  }
  return cachedApiApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  try {
    const rawUrl = req.url || '/api';
    if (
      rawUrl !== '/api' &&
      !rawUrl.startsWith('/api/') &&
      !rawUrl.startsWith('/api?')
    ) {
      req.url = rawUrl.startsWith('/') ? `/api${rawUrl}` : `/api/${rawUrl}`;
    }
    const app = getApiApp();
    app(
      req as unknown as Parameters<typeof app>[0],
      res as unknown as Parameters<typeof app>[1]
    );
  } catch (err) {
    console.error('Vercel API handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'API server mengalami gangguan saat memproses permintaan.';
      res.end(JSON.stringify({ error: message }));
    }
  }
}
