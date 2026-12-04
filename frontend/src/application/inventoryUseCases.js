// Application Layer: Inventory Portal Use Cases (all traffic routed through Gatehouse Gateway)

export function createInventoryUseCases({ gatewayClient, storage }) {
  return {
    checkGatewayHealth() {
      return gatewayClient.checkHealth();
    },
    async signIn(email, password) {
      const { body } = await gatewayClient.request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      }, false);
      storage.saveTokens(body.accessToken, body.refreshToken);
      return body;
    },
    async signOut() {
      try { await gatewayClient.request('/auth/logout', { method: 'POST' }, false); } catch {}
      storage.clearTokens();
    },
    async getCurrentUser() {
      const { body } = await gatewayClient.request('/auth/me');
      return body;
    },
    listInventory() {
      return gatewayClient.request('/inventory');
    },
    createStockItem(payload) {
      return gatewayClient.request('/inventory', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    updateStockQty(id, stockQty) {
      return gatewayClient.request(`/inventory/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty })
      });
    },
    deleteStockItem(id) {
      return gatewayClient.request(`/inventory/${id}`, { method: 'DELETE' });
    }
  };
}
