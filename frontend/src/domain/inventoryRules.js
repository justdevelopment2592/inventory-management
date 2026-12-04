// Domain Layer: Pure inventory rules, permissions, and pagination (zero DOM/IO)

export function hasPermission(user, perm) {
  if (!user) return false;
  const list = user.effectivePermissions || [];
  return list.includes('*') || list.includes(perm);
}

export function isLowStock(item) {
  return Number(item.stockQty) <= Number(item.reorderLevel);
}

export function filterStockItems(items, { q, warehouse, status }) {
  const query = (q || '').trim().toLowerCase();
  return (items || []).filter((item) => {
    const low = isLowStock(item);
    if (query && !`${item.id} ${item.sku} ${item.name} ${item.category} ${item.warehouse}`.toLowerCase().includes(query)) {
      return false;
    }
    if (warehouse && item.warehouse !== warehouse) return false;
    if (status === 'low' && !low) return false;
    if (status === 'ok' && low) return false;
    return true;
  });
}

export function paginate(items, requestedPage, pageSize) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(pageSize) || 10);
  const totalElements = list.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / size));
  const page = Math.max(0, Math.min(Number(requestedPage) || 0, totalPages - 1));
  const startIdx = page * size;
  return {
    items: list.slice(startIdx, startIdx + size),
    page,
    size,
    totalElements,
    totalPages,
    start: totalElements === 0 ? 0 : startIdx + 1,
    end: Math.min(totalElements, startIdx + size),
    hasPrev: page > 0,
    hasNext: page < totalPages - 1
  };
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}
