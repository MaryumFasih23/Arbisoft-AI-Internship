import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app';
import { Prisma } from '../../src/generated/prisma/client';
import { errorHandler, notFoundHandler } from '../../src/middleware/error-handler';
import { serveFrontend } from '../../src/middleware/serve-frontend';

const app = createApp();

describe('application', () => {
  it('reports its health', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  it('sets security headers and hides the framework', async () => {
    const { headers } = await request(app).get('/api/health');

    expect(headers['content-security-policy']).toBeDefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('allows only the frontend origin', async () => {
    const { headers } = await request(app).get('/api/health').set('Origin', 'https://evil.example');

    expect(headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('returns a consistent error for unknown routes', async () => {
    const response = await request(app).get('/api/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'The requested resource was not found.' },
    });
  });

  it.each([
    new Prisma.PrismaClientKnownRequestError('Expired', { code: 'P2028', clientVersion: '' }),
    new Error('timeout exceeded when trying to connect'),
  ])('asks to try again when the database is busy: %s', async (error) => {
    const busy = express();
    busy.get('/', () => {
      throw error;
    });
    busy.use(errorHandler);
    const response = await request(busy).get('/');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ error: { code: 'BUSY' } });
  });

  it('serves the frontend next to the API', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'frontend-'));
    await mkdir(path.join(directory, 'assets'));
    await writeFile(path.join(directory, 'index.html'), '<title>App</title>');
    await writeFile(path.join(directory, 'assets/app-1.js'), 'run()');
    const site = express().use(serveFrontend(directory), notFoundHandler, errorHandler);
    const get = (address: string) => request(site).get(address);

    const page = await get('/groups/some-id');
    expect(page.text).toBe('<title>App</title>');
    expect(page.headers['cache-control']).toBe('no-cache');
    expect((await get('/assets/app-1.js')).headers['cache-control']).toContain('immutable');
    // A page instead of a missing script would be cached under the name of the script.
    expect((await get('/assets/old.js')).status).toBe(404);
    expect((await get('/api/unknown')).status).toBe(404);
    expect((await get('/../package.json')).text).toBe('<title>App</title>');
    await rm(directory, { recursive: true });
  });

  it('rejects malformed JSON', async () => {
    const response = await request(app)
      .post('/api/unknown')
      .set('Content-Type', 'application/json')
      .send('{"name":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'INVALID_JSON' } });
  });

  it('rejects bodies over the size limit', async () => {
    const response = await request(app)
      .post('/api/unknown')
      .send({ text: 'x'.repeat(101 * 1024) });

    expect(response.status).toBe(413);
  });
});
