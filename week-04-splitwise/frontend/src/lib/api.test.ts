import { api, ApiError } from './api';

const fetchMock = jest.fn();

beforeEach(() => {
  globalThis.fetch = fetchMock;
});

function respond(status: number, body?: unknown) {
  fetchMock.mockResolvedValue({
    ok: status < 400,
    status,
    json: () => (body === undefined ? Promise.reject(new SyntaxError()) : Promise.resolve(body)),
  });
}

describe('api', () => {
  it('sends JSON and returns the parsed response', async () => {
    respond(201, { id: '1' });

    await expect(api('/groups', { method: 'POST', body: { name: 'Trip' } })).resolves.toEqual({
      id: '1',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/groups',
      expect.objectContaining({ method: 'POST', body: '{"name":"Trip"}' }),
    );
  });

  it('exposes the error code and field messages', async () => {
    respond(400, {
      error: { code: 'VALIDATION_ERROR', message: 'Check the form', fields: { name: 'Required' } },
    });

    await expect(api('/groups')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      fields: { name: 'Required' },
    });
  });

  it('handles error responses without a JSON body', async () => {
    respond(502);

    await expect(api('/groups')).rejects.toEqual(
      new ApiError(502, 'UNKNOWN', 'Something went wrong. Please try again.'),
    );
  });

  it('reports network failures', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(api('/groups')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
