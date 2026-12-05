import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/createApp.ts';

const apiApp = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const rawUrl = req.url || '/api';
  if (rawUrl !== '/api' && !rawUrl.startsWith('/api/') && !rawUrl.startsWith('/api?')) {
    req.url = rawUrl.startsWith('/') ? `/api${rawUrl}` : `/api/${rawUrl}`;
  }
  apiApp(
    req as unknown as Parameters<typeof apiApp>[0],
    res as unknown as Parameters<typeof apiApp>[1]
  );
}
