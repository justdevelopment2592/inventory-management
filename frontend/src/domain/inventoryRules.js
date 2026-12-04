// Domain Layer: Pure Stockroom rules, tab permissions, formatting, and pagination

export const STOCKROOM_TABS = [
  { key: 'ov', label: 'Daily balance', perm: 'inventory.daily-balance:view' },
  { key: 'in', label: 'Stock in', perm: 'inventory.stock-in:create' },
  { key: 'out', label: 'Stock out', perm: 'inventory.stock-out:create' },
  { key: 'cnt', label: 'Daily count', perm: 'inventory.daily-count:create' },
  { key: 'led', label: 'Stock card', perm: 'inventory.stock-card:view' },
  { key: 'prd', label: 'Products', perm: 'inventory.products:view' },
  { key: 'prc', label: 'Pricing & Multi-Price', perm: 'inventory.pricing:view' }
];

export const IN_REF_TYPES = ['Delivery receipt', 'Supplier invoice'];
export const OUT_REF_TYPES = ['Issue slip', 'Delivery receipt', 'Sales invoice', 'Return slip'];
export const OUT_REASONS = ['Issue to branch', 'Sale', 'Damaged or expired', 'Return to supplier'];
export const PRICE_TIER_PRESETS = ['Default', 'Retail', 'Wholesale', 'Distributor', 'Branch', 'VIP', 'Promo'];

export function hasPermission(user, perm) {
  if (!perm) return true;
  if (!user) return false;
  const list = user.effectivePermissions || [];
  return list.includes('*') || list.includes(perm);
}

export function firstAllowedTab(user) {
  const found = STOCKROOM_TABS.find((t) => hasPermission(user, t.perm));
  return found ? found.key : 'ov';
}

export function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function daysAgoIso(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function formatLongDate(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr + 'T00:00').toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
  });
}

export function formatNum(n) {
  return Number(n || 0).toLocaleString('en-PH');
}

export function formatMoney(n, currency = 'PHP') {
  const val = Number(n || 0);
  const symbol = currency === 'USD' ? '$' : '₱';
  return `${symbol}${val.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function computeMarginPct(cost, price) {
  const c = Number(cost || 0);
  const p = Number(price || 0);
  if (p <= 0) return 0;
  return ((p - c) / p) * 100;
}

export function marginBadgeHtml(pct) {
  const n = Number(pct || 0);
  const cls = n < 0 ? 'bad' : n < 10 ? 'low' : 'ok';
  return `<span class="badge ${cls}">${n.toFixed(1)}%</span>`;
}

export function statusBadgeHtml(status) {
  if (status === 'OUT_OF_STOCK') return '<span class="badge bad">Out of stock</span>';
  if (status === 'REORDER') return '<span class="badge low">Reorder</span>';
  return '<span class="badge ok">OK</span>';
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
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}
