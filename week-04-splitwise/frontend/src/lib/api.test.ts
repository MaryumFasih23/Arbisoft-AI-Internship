import { failure, mockApi, session } from '../test/render-app';
import { api } from './api';
import { setAccessToken } from './session';

beforeEach(() => setAccessToken(undefined));

describe('api', () => {
  it('sends JSON and returns the parsed response', async () => {
    mockApi({
      'POST /groups': (body) => ({ status: 201, body: { id: '1', ...(body as object) } }),
    });

    await expect(api('/groups', { method: 'POST', body: { name: 'Trip' } })).resolves.toEqual({
      id: '1',
      name: 'Trip',
    });
  });

  it('exposes the error code and field messages', async () => {
    mockApi({ 'GET /groups': failure(400, 'VALIDATION_ERROR', 'Check', { name: 'Required' }) });

    await expect(api('/groups')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      fields: { name: 'Required' },
    });
  });

  it('handles error responses without a JSON body', async () => {
    mockApi({ 'GET /groups': { status: 502 } });

    await expect(api('/groups')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN' });
  });

  it('reports network failures', async () => {
    mockApi({});

    await expect(api('/groups')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('refreshes an expired session once for parallel requests', async () => {
    setAccessToken('expired');
    let expired = true;
    const reply = () =>
      expired ? failure(401, 'UNAUTHORIZED', 'Please log in.') : { body: { ok: true } };
    const fetchMock = mockApi({
      'GET /me': reply,
      'GET /groups': reply,
      'POST /auth/refresh': () => {
        expired = false;
        return { body: session };
      },
    });

    await expect(Promise.all([api('/me'), api('/groups')])).resolves.toEqual([
      { ok: true },
      { ok: true },
    ]);
    const refreshes = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/refresh');
    expect(refreshes).toHaveLength(1);
    const headers = fetchMock.mock.lastCall?.[1]?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer access-token');
  });

  it('fails when the session cannot be refreshed', async () => {
    setAccessToken('expired');
    const ended = failure(401, 'UNAUTHORIZED', 'Your session has ended.');
    mockApi({ 'GET /me': ended, 'POST /auth/refresh': ended });

    await expect(api('/me')).rejects.toMatchObject({ status: 401 });
  });
});
