import { apiRequest } from './api';

const originalFetch = global.fetch;

beforeEach(() => {
  window.localStorage.removeItem('ebc-resident-token');
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('resident API requests attach the separate resident token and unwrap API data', async () => {
  window.localStorage.setItem('ebc-resident-token', 'resident-jwt');
  global.fetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { requests: [] } }),
  });

  await expect(apiRequest('/api/requests/mine')).resolves.toEqual({ requests: [] });
  const [, options] = global.fetch.mock.calls[0];
  expect(options.headers.get('Authorization')).toBe('Bearer resident-jwt');
});

test('unauthorized resident requests clear the token and dispatch the logout event', async () => {
  window.localStorage.setItem('ebc-resident-token', 'expired-jwt');
  const unauthorized = jest.fn();
  window.addEventListener('ebc:resident-unauthorized', unauthorized);
  global.fetch.mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ success: false, error: 'Invalid or expired authentication token.' }),
  });

  await expect(apiRequest('/api/requests/mine')).rejects.toMatchObject({ status: 401 });
  expect(window.localStorage.getItem('ebc-resident-token')).toBeNull();
  expect(unauthorized).toHaveBeenCalledTimes(1);
  window.removeEventListener('ebc:resident-unauthorized', unauthorized);
});

test('public emergency requests deliberately omit resident authentication', async () => {
  window.localStorage.setItem('ebc-resident-token', 'resident-jwt');
  global.fetch.mockResolvedValue({
    ok: true,
    status: 201,
    json: async () => ({ success: true, data: { ambulance: { status: 'Pending' } } }),
  });

  await apiRequest('/api/ambulance', { method: 'POST', skipAuth: true });
  const [, options] = global.fetch.mock.calls[0];
  expect(options.headers.has('Authorization')).toBe(false);
});
