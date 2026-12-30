import path from 'node:path';
import { Router, static as serveStatic } from 'express';

// Serves the built frontend from the origin of the API. Other addresses get the page as well,
// because its router decides what they show. A missing script must stay a 404.
export function serveFrontend(directory: string) {
  const root = path.resolve(directory);
  const router = Router();

  // The names of these files change with their content.
  router.use('/assets', serveStatic(path.join(root, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(serveStatic(root, { index: false }));
  router.get(/^\/(?!(api|assets)(\/|$))/, (_req, res) => {
    res.sendFile('index.html', { root, headers: { 'Cache-Control': 'no-cache' } });
  });
  return router;
}
