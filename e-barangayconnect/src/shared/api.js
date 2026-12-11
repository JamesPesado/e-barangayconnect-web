export async function apiRequest(url, options = {}) {
  const { skipAuth = false, ...requestOptions } = options;
  const token = skipAuth ? '' : window.localStorage.getItem('ebc-resident-token');
  const headers = new Headers(requestOptions.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(url, { credentials: 'same-origin', ...requestOptions, headers });
  } catch (error) {
    const unavailable = new Error('SERVER_UNAVAILABLE');
    unavailable.code = 'SERVER_UNAVAILABLE';
    throw unavailable;
  }
  const contentType = response.headers.get('content-type') || '';
  let body = null;
  if (response.status !== 204) {
    if (!contentType.toLowerCase().includes('application/json')) {
      const friendly = new Error("We couldn't find that reference number. Please check and try again.");
      friendly.status = response.status;
      friendly.code = 'INVALID_RESPONSE';
      throw friendly;
    }
    try {
      body = await response.json();
    } catch (error) {
      const friendly = new Error("We couldn't find that reference number. Please check and try again.");
      friendly.status = response.status;
      friendly.code = 'INVALID_JSON';
      throw friendly;
    }
  }
  if (!response.ok || body?.success === false) {
    if (response.status === 401 && token) {
      window.localStorage.removeItem('ebc-resident-token');
      window.dispatchEvent(new Event('ebc:resident-unauthorized'));
    }
    const message = body?.error || body?.message || `HTTP_${response.status}`;
    const failure = new Error(message);
    failure.status = response.status;
    failure.code = message;
    failure.photoIndex = body.photoIndex;
    throw failure;
  }
  return body?.success === true ? body.data : body;
}
