// Infrastructure Adapter: Token storage in localStorage

const KEYS = {
  ACCESS: 'inv_access_token',
  REFRESH: 'inv_refresh_token'
};

export function createStorageAdapter() {
  return {
    getTokens() {
      return {
        accessToken: localStorage.getItem(KEYS.ACCESS) || '',
        refreshToken: localStorage.getItem(KEYS.REFRESH) || ''
      };
    },
    saveTokens(accessToken, refreshToken) {
      localStorage.setItem(KEYS.ACCESS, accessToken || '');
      localStorage.setItem(KEYS.REFRESH, refreshToken || '');
    },
    clearTokens() {
      localStorage.removeItem(KEYS.ACCESS);
      localStorage.removeItem(KEYS.REFRESH);
    }
  };
}
