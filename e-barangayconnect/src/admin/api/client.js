const TOKEN_KEY = 'ebc-admin-token';

export function getAdminToken() {
  return window.localStorage.getItem(TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearAdminToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}

function handleAdminAuthFailure(url) {
  if (!url.startsWith('/api/admin/')) return;
  clearAdminToken();
  window.dispatchEvent(new Event('ebc:admin-unauthorized'));
}

async function readJson(response) {
  if (response.status === 204) return null;
  return response.json();
}

function makeError(response, body) {
  const failure = new Error(body?.error || body?.message || `Request failed (${response.status}).`);
  failure.status = response.status;
  return failure;
}

export async function apiRequest(url, options = {}) {
  const { skipAuth = false, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers || {});
  const token = skipAuth ? '' : getAdminToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      ...requestOptions,
      headers,
    });
  } catch (error) {
    const unavailable = new Error('Unable to reach the server. Check your connection and try again.');
    unavailable.cause = error;
    throw unavailable;
  }

  const body = await readJson(response);
  if (!response.ok || body?.success === false) {
    const failure = makeError(response, body);
    if (response.status === 401 || response.status === 403) handleAdminAuthFailure(url);
    throw failure;
  }
  return body?.success === true ? body.data : body;
}

export async function apiDownload(url) {
  const headers = new Headers();
  const token = getAdminToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(url, { credentials: 'same-origin', headers });
  } catch (error) {
    throw new Error('Unable to reach the server. Check your connection and try again.');
  }

  if (!response.ok) {
    const body = await readJson(response);
    if (response.status === 401 || response.status === 403) handleAdminAuthFailure(url);
    throw makeError(response, body);
  }
  return response.blob();
}
