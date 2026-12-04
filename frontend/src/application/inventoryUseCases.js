// Application Layer: Stockroom Inventory Use Cases (all calls routed through Gatehouse Gateway)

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

    // 1. Daily Balance
    async getDailyBalance(date) {
      const q = date ? `?date=${encodeURIComponent(date)}` : '';
      const { body } = await gatewayClient.request(`/inventory/daily-balance${q}`);
      return body;
    },

    // 2. Stock In
    async getRecentStockIn() {
      const { body } = await gatewayClient.request('/inventory/stock-in/recent');
      return body;
    },
    async postStockIn(payload) {
      const { body } = await gatewayClient.request('/inventory/stock-in', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return body;
    },

    // 3. Stock Out
    async getRecentStockOut() {
      const { body } = await gatewayClient.request('/inventory/stock-out/recent');
      return body;
    },
    async postStockOut(payload) {
      const { body } = await gatewayClient.request('/inventory/stock-out', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return body;
    },

    // 4. Daily Count
    async getCountHistory() {
      const { body } = await gatewayClient.request('/inventory/counts');
      return body;
    },
    async postDailyCount(payload) {
      const { body } = await gatewayClient.request('/inventory/counts', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return body;
    },

    // 5. Stock Card
    async getStockCard({ productId, from, to, q }) {
      const params = new URLSearchParams();
      if (productId) params.set('productId', productId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (q) params.set('q', q);
      const { body } = await gatewayClient.request(`/inventory/movements?${params.toString()}`);
      return body;
    },

    // 6. Products & Pricing
    async listProducts() {
      const { body } = await gatewayClient.request('/inventory/products');
      return body;
    },
    async createProduct(payload) {
      const { body } = await gatewayClient.request('/inventory/products', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return body;
    },
    async updateProductPricing(productId, payload) {
      const { body } = await gatewayClient.request(`/inventory/products/${encodeURIComponent(productId)}/pricing`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      return body;
    },

    // 7. Multi-Price Tiers
    async listAllPrices() {
      const { body } = await gatewayClient.request('/inventory/prices');
      return body;
    },
    async addProductPrice(productId, payload) {
      const { body } = await gatewayClient.request(`/inventory/products/${encodeURIComponent(productId)}/prices`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return body;
    },
    async updateProductPrice(productId, priceId, payload) {
      const { body } = await gatewayClient.request(`/inventory/products/${encodeURIComponent(productId)}/prices/${encodeURIComponent(priceId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      return body;
    },
    async deleteProductPrice(productId, priceId) {
      const { body } = await gatewayClient.request(`/inventory/products/${encodeURIComponent(productId)}/prices/${encodeURIComponent(priceId)}`, {
        method: 'DELETE'
      });
      return body;
    }
  };
}
