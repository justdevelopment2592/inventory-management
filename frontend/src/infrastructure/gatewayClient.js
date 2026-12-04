// Infrastructure Adapter: Gatehouse API Gateway HTTP client with auto refresh-token rotation

export function createGatewayClient({ gatewayUrl, storage, onUnauthorized }) {
  async function tryRefresh() {
    const { refreshToken } = storage.getTokens();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${gatewayUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      if (!res.ok) return false;
      const data = await res.json();
      storage.saveTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      return false;
    }
  }

  async function request(path, opts = {}, allowRefresh = true) {
    const headers = { Accept: 'application/json', ...(opts.headers || {}) };
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const { accessToken } = storage.getTokens();
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

    const res = await fetch(`${gatewayUrl}${path}`, { ...opts, headers });
    if (res.status === 401 && allowRefresh && path !== '/auth/login' && path !== '/auth/refresh') {
      const ok = await tryRefresh();
      if (ok) return request(path, opts, false);
    }

    const raw = await res.text();
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = { raw }; }

    if (!res.ok) {
      if (res.status === 401 && path !== '/auth/login' && typeof onUnauthorized === 'function') {
        onUnauthorized();
      }
      const err = new Error((body && body.message) || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return { body, headers: res.headers, status: res.status };
  }

  return {
    request,
    async checkHealth() {
      try {
        const res = await fetch(`${gatewayUrl}/_gateway/health`);
        return res.ok;
      } catch {
        return false;
      }
    }
  };
}
