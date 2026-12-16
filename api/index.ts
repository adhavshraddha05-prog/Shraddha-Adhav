import type { Request, Response } from 'express';
import { createApiApp } from '../src/server/app.ts';

const app = createApiApp();

export default function handler(req: Request, res: Response) {
  // Normalize rewritten Vercel path (?__path=/api/...) back to req.url for Express routing
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  if (qIdx !== -1) {
    const searchParams = new URLSearchParams(rawUrl.slice(qIdx + 1));
    const rewrittenPath = searchParams.get('__path');
    if (rewrittenPath) {
      searchParams.delete('__path');
      const remainingQuery = searchParams.toString();
      const normalizedPath = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
      req.url = remainingQuery ? `${normalizedPath}?${remainingQuery}` : normalizedPath;
    }
  }

  return app(req, res);
}
