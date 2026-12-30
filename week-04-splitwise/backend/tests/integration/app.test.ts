import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app';
import { Prisma } from '../../src/generated/prisma/client';
import { errorHandler } from '../../src/middleware/error-handler';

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
