// Presentation Composition Root: Inventory Management Frontend

import {
  hasPermission,
  isLowStock,
  filterStockItems,
  paginate,
  escapeHtml as esc
} from '../domain/inventoryRules.js';
import { createStorageAdapter } from '../infrastructure/storageAdapter.js';
import { createGatewayClient } from '../infrastructure/gatewayClient.js';
import { createInventoryUseCases } from '../application/inventoryUseCases.js';

const storage = createStorageAdapter();
const state = {
  gatewayUrl: 'http://localhost:9090',
  user: null,
  items: [],
  page: 0,
  size: 10,
  totalPages: 1
};

let useCases = null;

function notify(msg, isErr = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.borderColor = isErr ? '#fecaca' : '#a7f3d0';
  t.style.display = 'block';
  clearTimeout(window._tt);
  window._tt = setTimeout(() => { t.style.display = 'none'; }, 3800);
}

function clearSessionUi() {
  storage.clearTokens();
  state.user = null;
  state.items = [];
  document.getElementById('stockTableBody').innerHTML = '';
  document.getElementById('invDeniedCard').classList.add('hidden');
  document.getElementById('dashboardScreen').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('userBadge').classList.add('hidden');
  document.getElementById('btnLogout').classList.add('hidden');
  document.getElementById('btnRefresh').classList.add('hidden');
}

function renderStockTable() {
  const filtered = filterStockItems(state.items, {
    q: document.getElementById('invf_q').value,
    warehouse: document.getElementById('invf_wh').value,
    status: document.getElementById('invf_status').value
  });
  const pg = paginate(filtered, state.page, state.size);
  state.page = pg.page;
  state.totalPages = pg.totalPages;

  const canEdit = hasPermission(state.user, 'inventory.stock-management:edit');
  const canDel = hasPermission(state.user, 'inventory.stock-management:delete');

  document.getElementById('stockTableBody').innerHTML = pg.items.length
    ? pg.items.map((item) => {
        const low = isLowStock(item);
        return `<tr>
          <td><strong>${esc(item.id)}</strong><br/><code>${esc(item.sku)}</code></td>
          <td><strong>${esc(item.name)}</strong><br/><small style="color:var(--muted)">${esc(item.category)}</small></td>
          <td><span class="badge">${esc(item.warehouse)}</span></td>
          <td><strong>${item.stockQty}</strong> ${low ? '<span class="badge low">LOW</span>' : '<span class="badge ok">OK</span>'}</td>
          <td>$${Number(item.unitPriceUsd).toFixed(2)}</td>
          <td><code>${esc(item.updatedBy)}</code></td>
          <td>
            <div class="row" style="gap:6px;">
              <button class="btn secondary sm" data-act="qty" data-id="${item.id}" data-qty="${item.stockQty + 1}" title="${canEdit ? 'Add 1' : 'Restricted'}">+1</button>
              <button class="btn secondary sm" data-act="qty" data-id="${item.id}" data-qty="${Math.max(0, item.stockQty - 1)}" title="${canEdit ? 'Remove 1' : 'Restricted'}">-1</button>
              <button class="btn danger sm" data-act="del" data-id="${item.id}" title="${canDel ? 'Delete' : 'Restricted'}">Delete</button>
            </div>
          </td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:18px;">No inventory items match the current filters.</td></tr>';

  document.getElementById('invPageSummary').textContent = `Showing ${pg.start}–${pg.end} of ${pg.totalElements} item(s)`;
  document.getElementById('invPageIndicator').textContent = `Page ${pg.page + 1} of ${pg.totalPages}`;
  document.getElementById('invBtnFirst').disabled = !pg.hasPrev;
  document.getElementById('invBtnPrev').disabled = !pg.hasPrev;
  document.getElementById('invBtnNext').disabled = !pg.hasNext;
  document.getElementById('invBtnLast').disabled = !pg.hasNext;
}

async function loadInventory() {
  const deniedCard = document.getElementById('invDeniedCard');
  try {
    const { body, headers } = await useCases.listInventory();
    deniedCard.classList.add('hidden');
    document.getElementById('kpiTotal').textContent = body.count;
    document.getElementById('kpiLow').textContent = body.lowStockCount;
    document.getElementById('kpiCache').textContent = headers.get('x-gatehouse-cache') || 'MISS';
    const id = body.verifiedGatewayIdentity || {};
    document.getElementById('kpiIdentity').textContent = `${id.email || 'anon'} (${id.roles || 'no-role'})`;

    state.items = body.items || [];
    const whSel = document.getElementById('invf_wh');
    const prevWh = whSel.value;
    const warehouses = Array.from(new Set(state.items.map((i) => i.warehouse).filter(Boolean))).sort();
    whSel.innerHTML = '<option value="">All Warehouses</option>' +
      warehouses.map((w) => `<option value="${esc(w)}">${esc(w)}</option>`).join('');
    whSel.value = prevWh;
    renderStockTable();
  } catch {
    state.items = [];
    document.getElementById('stockTableBody').innerHTML = '';
    document.getElementById('kpiTotal').textContent = '—';
    document.getElementById('kpiLow').textContent = '—';
    deniedCard.classList.remove('hidden');
  }
}

async function showDashboard() {
  state.user = await useCases.getCurrentUser();
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('dashboardScreen').classList.remove('hidden');
  document.getElementById('btnLogout').classList.remove('hidden');
  document.getElementById('btnRefresh').classList.remove('hidden');

  const roles = (state.user.roles || []).map((r) => r.name).join(', ') || 'none';
  const ub = document.getElementById('userBadge');
  ub.textContent = `${state.user.email} · [${roles}]`;
  ub.classList.remove('hidden');

  const canCreate = hasPermission(state.user, 'inventory.stock-management:create');
  document.getElementById('createPermHint').innerHTML = canCreate
    ? 'Add new stock items to the warehouse catalog.'
    : '<span style="color:var(--color-warning); font-weight:500;">Read-only access. Contact your Administrator if you need permission to add or modify inventory.</span>';

  await loadInventory();
}

function bindEvents() {
  document.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [email, pass] = btn.dataset.demo.split('|');
      document.getElementById('emailInput').value = email;
      document.getElementById('passwordInput').value = pass;
    });
  });

  const handleLogin = async () => {
    document.getElementById('loginErr').textContent = '';
    try {
      const res = await useCases.signIn(
        document.getElementById('emailInput').value.trim(),
        document.getElementById('passwordInput').value
      );
      await showDashboard();
      notify('Authenticated via Gatehouse Gateway as ' + res.user.email);
    } catch (e) {
      document.getElementById('loginErr').textContent = e.message;
    }
  };

  document.getElementById('btnLogin').addEventListener('click', handleLogin);
  document.getElementById('passwordInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLogin(); });
  document.getElementById('btnLogout').addEventListener('click', async () => { await useCases.signOut(); clearSessionUi(); });
  document.getElementById('btnRefresh').addEventListener('click', async () => {
    try { await showDashboard(); notify('Synced permissions & stock through Gateway'); }
    catch (e) { notify(e.message, true); }
  });

  document.getElementById('btnCreateStock').addEventListener('click', async () => {
    try {
      await useCases.createStockItem({
        sku: document.getElementById('inSku').value.trim(),
        name: document.getElementById('inName').value.trim(),
        category: document.getElementById('inCat').value.trim(),
        warehouse: document.getElementById('inWh').value.trim(),
        stockQty: parseInt(document.getElementById('inQty').value || '0', 10),
        reorderLevel: parseInt(document.getElementById('inReorder').value || '5', 10),
        unitPriceUsd: parseFloat(document.getElementById('inPrice').value || '99')
      });
      document.getElementById('inSku').value = '';
      document.getElementById('inName').value = '';
      notify('SKU added via Gateway');
      await loadInventory();
    } catch (e) { notify('Gateway rejected: ' + e.message, true); }
  });

  document.getElementById('stockTableBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    try {
      if (btn.dataset.act === 'qty') {
        await useCases.updateStockQty(btn.dataset.id, parseInt(btn.dataset.qty, 10));
        notify(`Updated ${btn.dataset.id} quantity`);
        await loadInventory();
      } else if (btn.dataset.act === 'del') {
        await useCases.deleteStockItem(btn.dataset.id);
        notify(`Deleted ${btn.dataset.id}`);
        await loadInventory();
      }
    } catch (err) { notify('Gateway rejected: ' + err.message, true); }
  });

  ['invf_q', 'invf_wh', 'invf_status'].forEach((id) => {
    document.getElementById(id).addEventListener(id === 'invf_q' ? 'input' : 'change', () => {
      state.page = 0;
      renderStockTable();
    });
  });
  document.getElementById('btnResetFilters').addEventListener('click', () => {
    document.getElementById('invf_q').value = '';
    document.getElementById('invf_wh').value = '';
    document.getElementById('invf_status').value = '';
    state.page = 0;
    renderStockTable();
  });
  document.getElementById('invPageSize').addEventListener('change', (e) => {
    state.size = parseInt(e.target.value, 10) || 10;
    state.page = 0;
    renderStockTable();
  });
  document.getElementById('invBtnFirst').addEventListener('click', () => { state.page = 0; renderStockTable(); });
  document.getElementById('invBtnPrev').addEventListener('click', () => { state.page = Math.max(0, state.page - 1); renderStockTable(); });
  document.getElementById('invBtnNext').addEventListener('click', () => { state.page = Math.min(state.totalPages - 1, state.page + 1); renderStockTable(); });
  document.getElementById('invBtnLast').addEventListener('click', () => { state.page = Math.max(0, state.totalPages - 1); renderStockTable(); });
}

async function init() {
  try {
    const cfg = await (await fetch('/config.json')).json();
    if (cfg.gatewayUrl) state.gatewayUrl = cfg.gatewayUrl;
  } catch {}
  document.getElementById('gwUrlLabel').textContent = state.gatewayUrl;
  document.getElementById('gwRouteHint').textContent = `${state.gatewayUrl}/inventory`;

  const gatewayClient = createGatewayClient({
    gatewayUrl: state.gatewayUrl,
    storage,
    onUnauthorized: clearSessionUi
  });
  useCases = createInventoryUseCases({ gatewayClient, storage });
  bindEvents();

  const healthy = await useCases.checkGatewayHealth();
  const pill = document.getElementById('gwStatusPill');
  pill.className = healthy ? 'pill ok' : 'pill warn';
  pill.textContent = healthy ? 'Gateway :9090 Connected' : 'Gateway Unreachable';

  if (storage.getTokens().accessToken) {
    try { await showDashboard(); return; } catch {}
  }
  clearSessionUi();
}

init();
