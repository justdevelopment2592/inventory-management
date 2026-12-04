// Presentation Layer Composition Root: Stockroom Daily Inventory Management

import {
  STOCKROOM_TABS,
  IN_REF_TYPES,
  OUT_REF_TYPES,
  OUT_REASONS,
  PRICE_TIER_PRESETS,
  hasPermission,
  firstAllowedTab,
  todayIso,
  daysAgoIso,
  formatLongDate,
  formatNum,
  formatMoney,
  computeMarginPct,
  marginBadgeHtml,
  statusBadgeHtml,
  paginate,
  escapeHtml as esc
} from '../domain/inventoryRules.js';
import { createStorageAdapter } from '../infrastructure/storageAdapter.js';
import { createGatewayClient } from '../infrastructure/gatewayClient.js';
import { createInventoryUseCases } from '../application/inventoryUseCases.js';

const storage = createStorageAdapter();
let useCases = null;

const TODAY = todayIso();

function blankDocForm(kind) {
  return {
    date: TODAY,
    party: '',
    refType: kind === 'in' ? IN_REF_TYPES[0] : OUT_REF_TYPES[0],
    refNo: '',
    reason: OUT_REASONS[0],
    lines: [{ productId: '', priceTierId: '', qty: '' }]
  };
}

function blankProductForm() {
  return {
    sku: '',
    name: '',
    unit: '',
    reorderLevel: '',
    openingQty: '',
    unitCost: '',
    defaultPrice: '',
    tiers: []
  };
}

function blankTierForm() {
  return {
    editingId: '',
    productId: '',
    tierName: 'Wholesale',
    minQty: '10',
    price: '',
    currency: 'PHP',
    active: true,
    isDefault: false
  };
}

const st = {
  gatewayUrl: 'http://localhost:9090',
  user: null,
  tab: 'ov',
  products: [],
  prices: [],
  ov: { date: TODAY, q: '', status: '', page: 0, size: 10, data: null },
  in: { form: blankDocForm('in'), recent: [], q: '', page: 0, size: 10 },
  out: { form: blankDocForm('out'), recent: [], q: '', page: 0, size: 10 },
  cnt: { date: TODAY, by: '', counts: {}, balData: null, history: [], hPage: 0, hSize: 10 },
  led: { productId: '', from: daysAgoIso(7), to: TODAY, q: '', page: 0, size: 15, data: null },
  prd: { form: blankProductForm(), q: '', status: '', page: 0, size: 10 },
  prc: {
    baseForm: { productId: '', unitCost: '', defaultPrice: '' },
    tierForm: blankTierForm(),
    q: '',
    productId: '',
    activeFilter: '',
    page: 0,
    size: 10
  }
};

function toast(msg, isErr = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.borderColor = isErr ? '#fecaca' : '#a7f3d0';
  t.style.display = 'block';
  clearTimeout(toast._h);
  toast._h = setTimeout(() => { t.style.display = 'none'; }, 3500);
}

function clearSessionUi() {
  storage.clearTokens();
  st.user = null;
  st.products = [];
  st.prices = [];
  document.getElementById('stockroomMain').innerHTML = '';
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('userBadge').classList.add('hidden');
  document.getElementById('btnLogout').classList.add('hidden');
  document.getElementById('btnSync').classList.add('hidden');
}

function renderPaginationHtml(pg, prefix) {
  return `
    <div class="row" style="justify-content:space-between; align-items:center; margin-top:14px; padding-top:12px; border-top:1px solid var(--border);">
      <div style="font-size:12.5px; color:var(--muted);">Showing ${pg.start}–${pg.end} of ${pg.totalElements} record(s)</div>
      <div class="row" style="align-items:center; gap:8px;">
        <label style="margin:0; font-size:12px;">Per page:</label>
        <select data-pg-size="${prefix}" style="width:72px; padding:5px 8px;">
          ${[5, 10, 15, 25, 50].map((n) => `<option value="${n}" ${n === pg.size ? 'selected' : ''}>${n}</option>`).join('')}
        </select>
        <button class="btn secondary sm" data-pg-go="${prefix}:0" ${!pg.hasPrev ? 'disabled' : ''}>« First</button>
        <button class="btn secondary sm" data-pg-go="${prefix}:${Math.max(0, pg.page - 1)}" ${!pg.hasPrev ? 'disabled' : ''}>‹ Prev</button>
        <span class="pill">Page ${pg.page + 1} of ${pg.totalPages}</span>
        <button class="btn secondary sm" data-pg-go="${prefix}:${Math.min(pg.totalPages - 1, pg.page + 1)}" ${!pg.hasNext ? 'disabled' : ''}>Next ›</button>
        <button class="btn secondary sm" data-pg-go="${prefix}:${Math.max(0, pg.totalPages - 1)}" ${!pg.hasNext ? 'disabled' : ''}>Last »</button>
      </div>
    </div>`;
}

function renderAccessDenied(tabLabel) {
  return `<div class="denied-card">
    <h2>&#128274; Access Denied</h2>
    <p style="font-size:14px; margin-bottom:8px;">You do not have permission to access "${esc(tabLabel)}".</p>
    <p style="font-size:13px; color:var(--muted); margin:0;">Please contact your Administrator if you believe you should have access to this page.</p>
  </div>`;
}

function renderSidebar() {
  document.getElementById('stockroomNav').innerHTML = STOCKROOM_TABS.map((t) => {
    const allowed = hasPermission(st.user, t.perm);
    return `<button class="${t.key === st.tab ? 'active' : ''}" data-nav="${t.key}">
      <span>${esc(t.label)}</span>
      ${allowed ? '' : '<span title="Restricted — contact your Administrator" style="opacity:0.65;font-size:11px;">🔒</span>'}
    </button>`;
  }).join('');
}

// =========================================================================
// Screen Renderers
// =========================================================================

function renderDailyBalance() {
  const d = st.ov.data;
  if (!d) return '<div class="card">Loading daily balance…</div>';
  const q = st.ov.q.trim().toLowerCase();
  const filtered = (d.rows || []).filter((r) => {
    if (st.ov.status && r.status !== st.ov.status) return false;
    if (q && !`${r.sku} ${r.name} ${r.unit}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const pg = paginate(filtered, st.ov.page, st.ov.size);
  st.ov.page = pg.page;

  return `
    <div class="row" style="justify-content:space-between; align-items:flex-end; margin-bottom:14px;">
      <div>
        <h2 style="margin-bottom:2px;">Daily balance</h2>
        <p class="sub" style="margin:0;">Beginning balance, movements, ending balance, and stock valuation on ${esc(formatLongDate(d.date))}.</p>
      </div>
      <div style="width:180px;">
        <label>Date</label>
        <input type="date" id="ovDate" value="${esc(st.ov.date)}" max="${TODAY}" />
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><small>Products</small><strong>${formatNum(d.totalProducts)}</strong></div>
      <div class="kpi"><small>Need reorder</small><strong style="color:${d.needReorderCount ? 'var(--color-warning)' : 'var(--text)'};">${formatNum(d.needReorderCount)}</strong></div>
      <div class="kpi"><small>Receipts / Issues</small><strong>${formatNum(d.receiptsCount)} / ${formatNum(d.issuesCount)}</strong></div>
      <div class="kpi"><small>Stock Value (at Cost)</small><strong>${formatMoney(d.totalStockValue)}</strong></div>
    </div>

    <div class="card">
      <div class="row" style="margin-bottom:12px;">
        <div style="flex:1.4; min-width:190px;"><label>Search Product</label><input id="ovQ" value="${esc(st.ov.q)}" placeholder="Search SKU or product name…" /></div>
        <div style="width:160px;">
          <label>Status</label>
          <select id="ovStatus">
            <option value="">All Status</option>
            <option value="OK" ${st.ov.status === 'OK' ? 'selected' : ''}>OK</option>
            <option value="REORDER" ${st.ov.status === 'REORDER' ? 'selected' : ''}>Reorder</option>
            <option value="OUT_OF_STOCK" ${st.ov.status === 'OUT_OF_STOCK' ? 'selected' : ''}>Out of stock</option>
          </select>
        </div>
        <button class="btn secondary sm" data-act="reset-ov">Reset</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th><th>Unit</th>
              <th class="num">Beginning</th><th class="num">In</th><th class="num">Out</th><th class="num">Adjust</th><th class="num">Ending</th>
              <th class="num">Unit Cost</th><th class="num">Stock Value</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${pg.items.length ? pg.items.map((r) => `<tr>
              <td><strong>${esc(r.name)}</strong><br/><code>${esc(r.sku)}</code></td>
              <td>${esc(r.unit)}</td>
              <td class="num">${formatNum(r.beginning)}</td>
              <td class="num ${r.stockIn ? 'pos' : ''}">${r.stockIn ? '+' + formatNum(r.stockIn) : '0'}</td>
              <td class="num ${r.stockOut ? 'neg' : ''}">${r.stockOut ? '-' + formatNum(r.stockOut) : '0'}</td>
              <td class="num ${r.adjustment > 0 ? 'pos' : r.adjustment < 0 ? 'neg' : ''}">${r.adjustment > 0 ? '+' : ''}${formatNum(r.adjustment)}</td>
              <td class="num"><strong>${formatNum(r.ending)}</strong></td>
              <td class="num">${formatMoney(r.unitCost)}</td>
              <td class="num"><strong>${formatMoney(r.stockValue)}</strong></td>
              <td>${statusBadgeHtml(r.status)}</td>
            </tr>`).join('') : '<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:18px;">No products match filters.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(pg, 'ov')}
    </div>`;
}

function renderDocScreen(kind) {
  const isIn = kind === 'in';
  const f = st[kind].form;
  const prodMap = Object.fromEntries(st.products.map((p) => [p.id, p]));

  let outGrandTotal = 0;
  const linesHtml = f.lines.map((l, idx) => {
    const p = prodMap[l.productId];
    if (isIn) {
      return `<div class="line-row">
        <select data-line-prod="${kind}:${idx}">
          <option value="">Choose product…</option>
          ${st.products.map((pr) => `<option value="${pr.id}" ${l.productId === pr.id ? 'selected' : ''}>${esc(pr.sku)} · ${esc(pr.name)}</option>`).join('')}
        </select>
        <input type="number" min="1" step="1" placeholder="Qty" value="${esc(l.qty)}" data-line-qty="${kind}:${idx}" />
        <span style="font-size:12.5px; color:var(--muted);">${p ? `${esc(p.unit)} · on hand ${formatNum(p.onHand)} · cost ${formatMoney(p.unitCost)}` : ''}</span>
        <button class="btn secondary sm" data-act="del-line" data-kind="${kind}" data-idx="${idx}">×</button>
      </div>`;
    }

    const activeTiers = p ? (p.prices || []).filter((t) => t.active) : [];
    const selectedTier = activeTiers.find((t) => t.id === l.priceTierId);
    const qtyNum = Number(l.qty) > 0 ? Number(l.qty) : 0;
    const lineTotal = selectedTier && qtyNum > 0 ? Number(selectedTier.price) * qtyNum : 0;
    outGrandTotal += lineTotal;

    return `<div class="line-row-out">
      <select data-line-prod="${kind}:${idx}">
        <option value="">1. Choose product…</option>
        ${st.products.map((pr) => `<option value="${pr.id}" ${l.productId === pr.id ? 'selected' : ''}>${esc(pr.sku)} · ${esc(pr.name)}</option>`).join('')}
      </select>
      <select data-line-tier="${idx}" ${!p ? 'disabled' : ''}>
        <option value="">${p ? '2. Select price tier (required)…' : 'Select product first…'}</option>
        ${activeTiers.map((t) => `<option value="${t.id}" ${l.priceTierId === t.id ? 'selected' : ''}>${esc(t.tierName)}${t.isDefault ? ' ★' : ''} (${formatNum(t.minQty)}+) — ${formatMoney(t.price, t.currency)}</option>`).join('')}
      </select>
      <input type="number" min="${selectedTier ? selectedTier.minQty : 1}" step="1" placeholder="${selectedTier ? '3. Qty (' + selectedTier.minQty + '+)' : 'Select price'}" value="${esc(l.qty)}" data-line-qty="${kind}:${idx}" ${!selectedTier ? 'disabled' : ''} />
      <span data-line-summary="${idx}" style="font-size:12.5px; color:var(--muted);">
        ${p && selectedTier
          ? `<strong>${formatMoney(lineTotal, selectedTier.currency)}</strong> · on hand ${formatNum(p.onHand)} ${esc(p.unit)}`
          : p
            ? `on hand ${formatNum(p.onHand)} ${esc(p.unit)} · <em>select price first</em>`
            : ''}
      </span>
      <button class="btn secondary sm" data-act="del-line" data-kind="${kind}" data-idx="${idx}">×</button>
    </div>`;
  }).join('');

  const q = st[kind].q.trim().toLowerCase();
  const filteredDocs = st[kind].recent.filter((doc) =>
    !q || `${doc.date} ${doc.refType} ${doc.refNo} ${doc.party} ${doc.createdBy}`.toLowerCase().includes(q)
  );
  const pg = paginate(filteredDocs, st[kind].page, st[kind].size);
  st[kind].page = pg.page;

  return `
    <h2>${isIn ? 'Stock in' : 'Stock out'}</h2>
    <p class="sub">${isIn
      ? 'Record goods received. Each receipt requires a unique supplier document number.'
      : 'Record goods leaving the stockroom. Select the product and its price tier first before entering quantity.'}</p>

    <div class="card">
      <div class="grid-form">
        <div><label>${isIn ? 'Date received' : 'Date issued'}</label><input type="date" max="${TODAY}" value="${esc(f.date)}" data-doc-field="${kind}:date" /></div>
        <div><label>${isIn ? 'Supplier' : 'Issued to / customer'}</label><input value="${esc(f.party)}" placeholder="${isIn ? 'Supplier name' : 'Branch or customer'}" data-doc-field="${kind}:party" /></div>
        ${isIn ? '' : `<div><label>Reason</label><select data-doc-field="out:reason">${OUT_REASONS.map((r) => `<option ${f.reason === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
        <div><label>Reference document</label><select data-doc-field="${kind}:refType">${(isIn ? IN_REF_TYPES : OUT_REF_TYPES).map((r) => `<option ${f.refType === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
        <div><label>Document no. (required)</label><input value="${esc(f.refNo)}" placeholder="${isIn ? 'DR-20401' : 'IS-0105'}" data-doc-field="${kind}:refNo" /></div>
      </div>

      <h3 style="margin-top:16px; margin-bottom:4px;">Items ${isIn ? '' : '<span style="font-weight:400; font-size:12px; color:var(--muted);">(1. Product → 2. Price Tier → 3. Qty)</span>'}</h3>
      ${linesHtml}
      <div class="row" style="margin-top:14px; justify-content:space-between; align-items:center;">
        <div class="row">
          <button class="btn secondary sm" data-act="add-line" data-kind="${kind}">+ Add item</button>
          <button class="btn" data-act="save-doc" data-kind="${kind}">${isIn ? 'Save stock in' : 'Save stock out'}</button>
        </div>
        ${isIn ? '' : `<div style="font-size:14px;">Total Amount: <strong id="outGrandTotal">${formatMoney(outGrandTotal)}</strong></div>`}
      </div>
    </div>

    <div class="card">
      <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:10px;">
        <h3 style="margin:0;">Recent ${isIn ? 'receipts' : 'issues'}</h3>
        <div style="width:240px;"><input id="docFilterQ" data-doc-search="${kind}" value="${esc(st[kind].q)}" placeholder="Filter document or party…" /></div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Document</th><th>${isIn ? 'Supplier' : 'Issued to'}</th><th class="num">Items</th><th class="num">Total qty</th>${isIn ? '' : '<th class="num">Total amount</th>'}<th>Recorded by</th></tr></thead>
          <tbody>
            ${pg.items.length ? pg.items.map((d) => `<tr>
              <td>${esc(d.date)}</td>
              <td>${esc(d.refType)} <code>${esc(d.refNo)}</code></td>
              <td>${esc(d.party)}</td>
              <td class="num">${formatNum(d.itemCount)}</td>
              <td class="num"><strong>${formatNum(d.totalQty)}</strong></td>
              ${isIn ? '' : `<td class="num"><strong>${Number(d.totalAmount) > 0 ? formatMoney(d.totalAmount) : '—'}</strong></td>`}
              <td><code>${esc(d.createdBy)}</code></td>
            </tr>`).join('') : `<tr><td colspan="${isIn ? 6 : 7}" style="text-align:center;color:var(--muted);padding:16px;">No documents recorded yet.</td></tr>`}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(pg, kind)}
    </div>`;
}

function renderDailyCount() {
  const balRows = (st.cnt.balData && st.cnt.balData.rows) || [];
  let countedCount = 0;
  let varianceCount = 0;

  const rowsHtml = balRows.map((r) => {
    const raw = st.cnt.counts[r.productId];
    const has = raw !== undefined && raw !== '';
    const diff = has ? Number(raw) - r.ending : 0;
    if (has) countedCount++;
    if (has && diff !== 0) varianceCount++;
    return `<tr>
      <td><strong>${esc(r.name)}</strong><br/><code>${esc(r.sku)}</code></td>
      <td>${esc(r.unit)}</td>
      <td class="num">${formatNum(r.ending)}</td>
      <td style="width:140px;"><input type="number" min="0" step="1" style="text-align:right;" value="${esc(raw ?? '')}" data-cnt-qty="${r.productId}" placeholder="—" /></td>
      <td class="num ${diff < 0 ? 'neg' : diff > 0 ? 'pos' : ''}" data-cnt-var="${r.productId}">${has ? (diff > 0 ? '+' : '') + formatNum(diff) : '—'}</td>
    </tr>`;
  }).join('');

  const hPg = paginate(st.cnt.history, st.cnt.hPage, st.cnt.hSize);
  st.cnt.hPage = hPg.page;

  return `
    <div class="row" style="justify-content:space-between; align-items:flex-end; margin-bottom:14px;">
      <div>
        <h2 style="margin-bottom:2px;">Daily count</h2>
        <p class="sub" style="margin:0;">Enter counted shelf quantities and post automatic adjustment movements for variances.</p>
      </div>
      <div style="width:180px;"><label>Count date</label><input type="date" id="cntDate" value="${esc(st.cnt.date)}" max="${TODAY}" /></div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Product</th><th>Unit</th><th class="num">System balance</th><th class="num" style="width:140px;">Counted</th><th class="num">Variance</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="5" style="color:var(--muted);">No products found.</td></tr>'}</tbody>
        </table>
      </div>
      <div class="row" style="margin-top:16px; justify-content:space-between; align-items:flex-end;">
        <div style="flex:1; max-width:300px;">
          <label>Counted by</label>
          <input id="cntBy" value="${esc(st.cnt.by || (st.user ? st.user.name : ''))}" placeholder="Your name" />
        </div>
        <div id="cntSummary" style="font-size:13px; color:var(--muted);">
          Counted <strong>${countedCount}</strong> of ${balRows.length} items · <strong>${varianceCount}</strong> with differences
        </div>
        <button class="btn" data-act="post-count">Post count and adjustments</button>
      </div>
    </div>

    <div class="card">
      <h3>Count history</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Reference</th><th>Counted by</th><th class="num">Items counted</th><th class="num">Adjusted</th><th>Posted by</th></tr></thead>
          <tbody>
            ${hPg.items.length ? hPg.items.map((h) => `<tr>
              <td>${esc(h.date)}</td>
              <td><code>${esc(h.refNo)}</code></td>
              <td>${esc(h.countedBy)}</td>
              <td class="num">${formatNum(h.itemsCounted)}</td>
              <td class="num">${formatNum(h.itemsAdjusted)}</td>
              <td><code>${esc(h.createdBy)}</code></td>
            </tr>`).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px;">No physical counts posted yet.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(hPg, 'cntHist')}
    </div>`;
}

function renderStockCard() {
  const L = st.led;
  const d = L.data;
  const rows = (d && d.rows) || [];
  const pg = paginate(rows, L.page, L.size);
  L.page = pg.page;

  return `
    <h2>Stock card</h2>
    <p class="sub">Immutable movement ledger with supporting documents. Select a product to inspect its running balance.</p>

    <div class="card">
      <div class="grid-form">
        <div>
          <label>Product</label>
          <select id="ledPid">
            <option value="">All products</option>
            ${st.products.map((p) => `<option value="${p.id}" ${L.productId === p.id ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div><label>From</label><input type="date" id="ledFrom" value="${esc(L.from)}" max="${TODAY}" /></div>
        <div><label>To</label><input type="date" id="ledTo" value="${esc(L.to)}" max="${TODAY}" /></div>
        <div><label>Search document or party</label><input id="ledQ" value="${esc(L.q)}" placeholder="DR-20388 or supplier…" /></div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Product</th><th>Document</th><th>Party / Note</th><th class="num">In</th><th class="num">Out</th><th class="num">${L.productId ? 'Balance' : 'Recorded by'}</th></tr>
          </thead>
          <tbody>
            ${L.productId && d && pg.page === 0 ? `<tr style="background:rgba(241,245,249,0.6);"><td colspan="6" style="color:var(--muted);">Balance before ${esc(L.from)}</td><td class="num"><strong>${formatNum(d.openingBalanceBeforeFrom)}</strong></td></tr>` : ''}
            ${pg.items.length ? pg.items.map((m) => {
              const isPositive = m.signedQty > 0;
              const absQty = Math.abs(m.signedQty);
              return `<tr>
                <td>${esc(m.date)}</td>
                <td><strong>${esc(m.productName)}</strong><br/><code>${esc(m.sku)}</code></td>
                <td>${esc(m.refType)} <code>${esc(m.refNo)}</code></td>
                <td>${esc(m.party || m.note || '—')}</td>
                <td class="num ${isPositive ? 'pos' : ''}">${isPositive ? '+' + formatNum(absQty) : ''}</td>
                <td class="num ${!isPositive ? 'neg' : ''}">${!isPositive ? '-' + formatNum(absQty) : ''}</td>
                <td class="num">${L.productId ? `<strong>${formatNum(m.runningBalance)}</strong>` : `<code>${esc(m.createdBy)}</code>`}</td>
              </tr>`;
            }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No movements match the filters.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(pg, 'led')}
    </div>`;
}

function renderProducts() {
  const canCreate = hasPermission(st.user, 'inventory.products:create');
  const canManagePricing = hasPermission(st.user, 'inventory.pricing:view');
  const q = st.prd.q.trim().toLowerCase();
  const filtered = st.products.filter((p) => {
    if (st.prd.status && p.status !== st.prd.status) return false;
    if (q && !`${p.sku} ${p.name} ${p.unit}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const pg = paginate(filtered, st.prd.page, st.prd.size);
  st.prd.page = pg.page;

  const np = st.prd.form;
  const newMargin = computeMarginPct(np.unitCost, np.defaultPrice);
  const tiersHtml = (np.tiers || []).map((t, idx) => `
    <div class="tier-row">
      <input list="tierPresets" value="${esc(t.tierName)}" placeholder="Tier name (e.g. Wholesale)" data-np-tier="${idx}:tierName" />
      <input type="number" min="1" step="1" value="${esc(t.minQty)}" placeholder="Min qty" data-np-tier="${idx}:minQty" />
      <input type="number" min="0" step="0.01" value="${esc(t.price)}" placeholder="Tier price" data-np-tier="${idx}:price" />
      <button class="btn secondary sm" data-act="del-np-tier" data-idx="${idx}">×</button>
    </div>`).join('');

  return `
    <h2>Products</h2>
    <p class="sub">Product catalog with unit cost, default selling price, multi-price tiers, and stock valuation.</p>

    <datalist id="tierPresets">
      ${PRICE_TIER_PRESETS.map((n) => `<option value="${esc(n)}"></option>`).join('')}
    </datalist>

    ${canCreate ? `<div class="card">
      <h3>Add product</h3>
      <div class="grid-form">
        <div><label>SKU</label><input id="npSku" value="${esc(np.sku)}" placeholder="MILK-1L" /></div>
        <div><label>Product name</label><input id="npName" value="${esc(np.name)}" placeholder="Evaporated milk, 370 ml" /></div>
        <div><label>Unit</label><input id="npUnit" value="${esc(np.unit)}" placeholder="can" /></div>
        <div><label>Reorder level</label><input id="npMin" type="number" min="0" value="${esc(np.reorderLevel)}" placeholder="24" /></div>
        <div><label>Opening quantity</label><input id="npOpen" type="number" min="0" value="${esc(np.openingQty)}" placeholder="0" /></div>
        <div><label>Unit cost (₱)</label><input id="npCost" type="number" min="0" step="0.01" value="${esc(np.unitCost)}" placeholder="42.00" /></div>
        <div><label>Default selling price (₱)</label><input id="npPrice" type="number" min="0" step="0.01" value="${esc(np.defaultPrice)}" placeholder="55.00" /></div>
      </div>
      <div id="npMarginPreview" style="margin-top:8px; font-size:12.5px; color:var(--muted);">${(Number(np.defaultPrice) > 0) ? `Estimated default margin: ${marginBadgeHtml(newMargin)}` : ''}</div>

      <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border);">
        <div class="row" style="justify-content:space-between; align-items:center;">
          <strong style="font-size:13px;">Multi-price tiers (optional)</strong>
          <button class="btn secondary sm" data-act="add-np-tier">+ Add price tier</button>
        </div>
        ${tiersHtml || '<div style="font-size:12.5px; color:var(--muted); margin-top:6px;">No extra tiers yet. Add Wholesale, Distributor, VIP, or bulk quantity tiers.</div>'}
      </div>

      <div class="row" style="margin-top:14px;">
        <button class="btn" data-act="add-prod">+ Add product</button>
      </div>
    </div>` : `<div class="card" style="background:rgba(255,251,235,0.88); border-color:#fde68a; color:var(--color-warning); font-size:13px;">
      Read-only product catalog. Contact your Administrator if you need permission to add products.
    </div>`}

    <div class="card">
      <div class="row" style="margin-bottom:12px;">
        <div style="flex:1.4; min-width:190px;"><label>Search Catalog</label><input id="prdQ" value="${esc(st.prd.q)}" placeholder="Search SKU, name, or unit…" /></div>
        <div style="width:160px;">
          <label>Status</label>
          <select id="prdStatus">
            <option value="">All Status</option>
            <option value="OK" ${st.prd.status === 'OK' ? 'selected' : ''}>OK</option>
            <option value="REORDER" ${st.prd.status === 'REORDER' ? 'selected' : ''}>Reorder</option>
            <option value="OUT_OF_STOCK" ${st.prd.status === 'OUT_OF_STOCK' ? 'selected' : ''}>Out of stock</option>
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th><th>Unit</th>
              <th class="num">Unit Cost</th><th class="num">Selling Price</th><th class="num">Margin</th>
              <th>Multi-Price Tiers</th>
              <th class="num">On Hand</th><th class="num">Stock Value</th><th>Status</th>
              ${canManagePricing ? '<th>Action</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${pg.items.length ? pg.items.map((p) => {
              const tiers = (p.prices || []).map((t) =>
                `<span class="tier-pill ${t.isDefault ? 'def' : ''} ${t.active ? '' : 'inactive'}">${esc(t.tierName)}${t.isDefault ? ' ★' : ''} (${formatNum(t.minQty)}+): ${formatMoney(t.price, t.currency)}</span>`
              ).join('');
              return `<tr>
                <td><strong>${esc(p.name)}</strong><br/><code>${esc(p.sku)}</code></td>
                <td>${esc(p.unit)}</td>
                <td class="num">${formatMoney(p.unitCost)}</td>
                <td class="num"><strong>${formatMoney(p.defaultPrice)}</strong></td>
                <td class="num">${marginBadgeHtml(p.marginPct)}</td>
                <td>${tiers || '<span style="color:var(--muted); font-size:12px;">Default only</span>'}</td>
                <td class="num"><strong>${formatNum(p.onHand)}</strong><br/><span style="font-size:11px; color:var(--muted);">min ${formatNum(p.reorderLevel)}</span></td>
                <td class="num">${formatMoney(p.stockValue)}</td>
                <td>${statusBadgeHtml(p.status)}</td>
                ${canManagePricing ? `<td><button class="btn secondary sm" data-act="open-pricing" data-pid="${esc(p.id)}">Pricing</button></td>` : ''}
              </tr>`;
            }).join('') : `<tr><td colspan="${canManagePricing ? 10 : 9}" style="text-align:center;color:var(--muted);padding:18px;">No products match filters.</td></tr>`}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(pg, 'prd')}
    </div>`;
}

function renderPricing() {
  const canUpdateBase = hasPermission(st.user, 'inventory.products:edit');
  const canCreateTier = hasPermission(st.user, 'inventory.pricing:create');
  const canUpdateTier = hasPermission(st.user, 'inventory.pricing:edit');
  const canDeleteTier = hasPermission(st.user, 'inventory.pricing:delete');

  const prodMap = Object.fromEntries(st.products.map((p) => [p.id, p]));
  const totalStockValue = st.products.reduce((acc, p) => acc + Number(p.stockValue || 0), 0);
  const avgMargin = st.products.length
    ? st.products.reduce((acc, p) => acc + Number(p.marginPct || 0), 0) / st.products.length
    : 0;
  const activeTiers = st.prices.filter((t) => t.active);
  const prodsWithTiers = new Set(activeTiers.map((t) => t.productId)).size;

  const bf = st.prc.baseForm;
  const tf = st.prc.tierForm;
  const tfProd = prodMap[tf.productId];
  const basePreviewMargin = computeMarginPct(bf.unitCost, bf.defaultPrice);
  const tierPreviewMargin = tfProd ? computeMarginPct(tfProd.unitCost, tf.price) : 0;

  const q = st.prc.q.trim().toLowerCase();
  const filtered = st.prices.filter((t) => {
    if (st.prc.productId && t.productId !== st.prc.productId) return false;
    if (st.prc.activeFilter === 'active' && !t.active) return false;
    if (st.prc.activeFilter === 'inactive' && t.active) return false;
    if (q && !`${t.sku} ${t.productName} ${t.tierName} ${t.currency}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const pg = paginate(filtered, st.prc.page, st.prc.size);
  st.prc.page = pg.page;

  return `
    <h2>Pricing & Multi-Price</h2>
    <p class="sub">Manage product unit costs, default selling prices, and quantity/channel multi-price tiers (Wholesale, Distributor, VIP, Promo).</p>

    <datalist id="tierPresets">
      ${PRICE_TIER_PRESETS.map((n) => `<option value="${esc(n)}"></option>`).join('')}
    </datalist>

    <div class="kpis">
      <div class="kpi"><small>Inventory Value (at Cost)</small><strong>${formatMoney(totalStockValue)}</strong></div>
      <div class="kpi"><small>Avg. Default Margin</small><strong>${avgMargin.toFixed(1)}%</strong></div>
      <div class="kpi"><small>Products w/ Multi-Price</small><strong>${formatNum(prodsWithTiers)} / ${formatNum(st.products.length)}</strong></div>
      <div class="kpi"><small>Active Price Tiers</small><strong>${formatNum(activeTiers.length)}</strong></div>
    </div>

    ${(canUpdateBase || canCreateTier) ? `<div class="grid-2">
      ${canUpdateBase ? `<div class="card">
        <h3>Update Product Cost &amp; Default Price</h3>
        <p class="sub" style="margin-bottom:12px;">Adjust purchase cost and standard retail selling price for any product.</p>
        <div style="margin-bottom:10px;">
          <label>Product</label>
          <select id="prcBasePid">
            <option value="">Choose product…</option>
            ${st.products.map((p) => `<option value="${p.id}" ${bf.productId === p.id ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)} (Cost ${formatMoney(p.unitCost)} / Price ${formatMoney(p.defaultPrice)})</option>`).join('')}
          </select>
        </div>
        <div class="grid-form">
          <div><label>Unit Cost (₱)</label><input id="prcBaseCost" type="number" min="0" step="0.01" value="${esc(bf.unitCost)}" placeholder="0.00" /></div>
          <div><label>Default Selling Price (₱)</label><input id="prcBasePrice" type="number" min="0" step="0.01" value="${esc(bf.defaultPrice)}" placeholder="0.00" /></div>
        </div>
        <div style="margin-top:10px; font-size:12.5px; color:var(--muted);">
          Calculated margin: <span id="prcBaseMargin">${marginBadgeHtml(basePreviewMargin)}</span>
        </div>
        <div class="row" style="margin-top:auto; padding-top:14px;">
          <button class="btn" data-act="save-base-pricing" ${!bf.productId ? 'disabled' : ''}>Save Cost &amp; Price</button>
        </div>
      </div>` : ''}

      ${(canCreateTier || (tf.editingId && canUpdateTier)) ? `<div class="card">
        <h3>${tf.editingId ? 'Edit Multi-Price Tier' : 'Add Multi-Price Tier'}</h3>
        <p class="sub" style="margin-bottom:12px;">Define tiered pricing by customer channel or minimum order quantity.</p>
        <div style="margin-bottom:10px;">
          <label>Product</label>
          <select id="prcTierPid" ${tf.editingId ? 'disabled' : ''}>
            <option value="">Choose product…</option>
            ${st.products.map((p) => `<option value="${p.id}" ${tf.productId === p.id ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)} (Cost ${formatMoney(p.unitCost)})</option>`).join('')}
          </select>
        </div>
        <div class="grid-form">
          <div><label>Tier Name</label><input id="prcTierName" list="tierPresets" value="${esc(tf.tierName)}" placeholder="Wholesale" /></div>
          <div><label>Min Qty</label><input id="prcTierMinQty" type="number" min="1" step="1" value="${esc(tf.minQty)}" placeholder="10" /></div>
          <div><label>Tier Price (₱)</label><input id="prcTierPrice" type="number" min="0" step="0.01" value="${esc(tf.price)}" placeholder="0.00" /></div>
          <div>
            <label>Currency</label>
            <select id="prcTierCurrency">
              <option value="PHP" ${tf.currency === 'PHP' ? 'selected' : ''}>PHP (₱)</option>
              <option value="USD" ${tf.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
            </select>
          </div>
        </div>
        ${tfProd ? `<div style="margin-top:10px; font-size:12.5px; color:var(--muted);">
          Product cost: <strong>${formatMoney(tfProd.unitCost)}</strong> · Default price: <strong>${formatMoney(tfProd.defaultPrice)}</strong> · Tier margin: <span id="prcTierMargin">${marginBadgeHtml(tierPreviewMargin)}</span>
        </div>` : ''}
        <label style="display:inline-flex; align-items:center; gap:8px; margin-top:10px; cursor:pointer; font-weight:500;">
          <input id="prcTierDefault" type="checkbox" style="width:auto;" ${tf.isDefault ? 'checked' : ''} />
          <span>Set as Default price tier (syncs with product default selling price)</span>
        </label>
        <div class="row" style="margin-top:auto; padding-top:14px;">
          <button class="btn" data-act="save-tier" ${!tf.productId ? 'disabled' : ''}>${tf.editingId ? 'Update Tier' : '+ Add Price Tier'}</button>
          ${tf.editingId ? '<button class="btn secondary sm" data-act="cancel-tier-edit">Cancel</button>' : ''}
        </div>
      </div>` : ''}
    </div>` : `<div class="card" style="background:rgba(255,251,235,0.88); border-color:#fde68a; color:var(--color-warning); font-size:13px;">
      Read-only pricing view. Contact your Administrator if you need permission to edit costs or multi-price tiers.
    </div>`}

    <div class="card">
      <div class="row" style="margin-bottom:12px;">
        <div style="flex:1.4; min-width:190px;"><label>Search Tiers</label><input id="prcQ" value="${esc(st.prc.q)}" placeholder="Search SKU, product, or tier name…" /></div>
        <div style="width:220px;">
          <label>Filter Product</label>
          <select id="prcFilterPid">
            <option value="">All Products</option>
            ${st.products.map((p) => `<option value="${p.id}" ${st.prc.productId === p.id ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div style="width:140px;">
          <label>Status</label>
          <select id="prcFilterActive">
            <option value="">All</option>
            <option value="active" ${st.prc.activeFilter === 'active' ? 'selected' : ''}>Active</option>
            <option value="inactive" ${st.prc.activeFilter === 'inactive' ? 'selected' : ''}>Inactive</option>
          </select>
        </div>
        <button class="btn secondary sm" data-act="reset-prc">Reset</button>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th><th>Price Tier</th><th class="num">Min Qty</th>
              <th class="num">Unit Cost</th><th class="num">Tier Price</th><th class="num">Margin</th>
              <th>Status</th>
              ${(canUpdateTier || canDeleteTier) ? '<th>Actions</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${pg.items.length ? pg.items.map((t) => `<tr>
              <td><strong>${esc(t.productName)}</strong><br/><code>${esc(t.sku)}</code></td>
              <td><span class="tier-pill ${t.isDefault ? 'def' : ''} ${t.active ? '' : 'inactive'}">${esc(t.tierName)}${t.isDefault ? ' ★ Default' : ''}</span></td>
              <td class="num">${formatNum(t.minQty)}+ ${esc(t.unit)}</td>
              <td class="num">${formatMoney(t.unitCost)}</td>
              <td class="num"><strong>${formatMoney(t.price, t.currency)}</strong></td>
              <td class="num">${marginBadgeHtml(t.marginPct)}</td>
              <td><span class="badge ${t.active ? 'ok' : 'low'}">${t.active ? 'Active' : 'Inactive'}</span></td>
              ${(canUpdateTier || canDeleteTier) ? `<td>
                <div class="row" style="gap:6px;">
                  ${canUpdateTier ? `<button class="btn secondary sm" data-act="edit-tier" data-tid="${esc(t.id)}">Edit</button>` : ''}
                  ${canUpdateTier && !t.isDefault && t.active ? `<button class="btn secondary sm" data-act="set-default-tier" data-tid="${esc(t.id)}">Set Default</button>` : ''}
                  ${canUpdateTier && !t.isDefault ? `<button class="btn secondary sm" data-act="toggle-tier" data-tid="${esc(t.id)}">${t.active ? 'Disable' : 'Enable'}</button>` : ''}
                  ${canDeleteTier && !t.isDefault ? `<button class="btn danger sm" data-act="del-tier" data-pid="${esc(t.productId)}" data-tid="${esc(t.id)}">Delete</button>` : ''}
                </div>
              </td>` : ''}
            </tr>`).join('') : `<tr><td colspan="${(canUpdateTier || canDeleteTier) ? 8 : 7}" style="text-align:center;color:var(--muted);padding:18px;">No price tiers match filters.</td></tr>`}
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(pg, 'prc')}
    </div>`;
}

function renderActiveView() {
  renderSidebar();
  const main = document.getElementById('stockroomMain');
  const tabMeta = STOCKROOM_TABS.find((t) => t.key === st.tab) || STOCKROOM_TABS[0];
  if (!hasPermission(st.user, tabMeta.perm)) {
    main.innerHTML = renderAccessDenied(tabMeta.label);
    return;
  }
  if (st.tab === 'ov') main.innerHTML = renderDailyBalance();
  else if (st.tab === 'in') main.innerHTML = renderDocScreen('in');
  else if (st.tab === 'out') main.innerHTML = renderDocScreen('out');
  else if (st.tab === 'cnt') main.innerHTML = renderDailyCount();
  else if (st.tab === 'led') main.innerHTML = renderStockCard();
  else if (st.tab === 'prd') main.innerHTML = renderProducts();
  else if (st.tab === 'prc') main.innerHTML = renderPricing();
}

async function loadTabData(tab) {
  st.tab = tab;
  const tabMeta = STOCKROOM_TABS.find((t) => t.key === tab) || STOCKROOM_TABS[0];
  if (!hasPermission(st.user, tabMeta.perm)) {
    renderActiveView();
    return;
  }
  try {
    if (hasPermission(st.user, 'inventory.products:view')) {
      st.products = await useCases.listProducts();
    }
    if (tab === 'ov') {
      st.ov.data = await useCases.getDailyBalance(st.ov.date);
    } else if (tab === 'in') {
      st.in.recent = await useCases.getRecentStockIn();
    } else if (tab === 'out') {
      st.out.recent = await useCases.getRecentStockOut();
    } else if (tab === 'cnt') {
      const [bal, hist] = await Promise.all([
        useCases.getDailyBalance(st.cnt.date),
        useCases.getCountHistory()
      ]);
      st.cnt.balData = bal;
      st.cnt.history = hist;
    } else if (tab === 'led') {
      st.led.data = await useCases.getStockCard({
        productId: st.led.productId,
        from: st.led.from,
        to: st.led.to,
        q: st.led.q
      });
    } else if (tab === 'prc') {
      st.prices = await useCases.listAllPrices();
      if (!st.prc.baseForm.productId && st.products.length) {
        const first = st.products[0];
        st.prc.baseForm = {
          productId: first.id,
          unitCost: String(first.unitCost ?? 0),
          defaultPrice: String(first.defaultPrice ?? 0)
        };
      }
      if (!st.prc.tierForm.productId && st.products.length) {
        st.prc.tierForm.productId = st.products[0].id;
      }
    }
    renderActiveView();
  } catch (e) {
    if (e.status === 403) {
      document.getElementById('stockroomMain').innerHTML = renderAccessDenied(tabMeta.label);
    } else {
      toast(e.message, true);
    }
  }
}

// =========================================================================
// Event Delegation
// =========================================================================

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
      await bootstrapSignedIn();
      toast('Signed in as ' + res.user.email);
    } catch (e) {
      document.getElementById('loginErr').textContent = e.message;
    }
  };
  document.getElementById('btnLogin').addEventListener('click', handleLogin);
  document.getElementById('passwordInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLogin(); });
  document.getElementById('btnLogout').addEventListener('click', async () => { await useCases.signOut(); clearSessionUi(); });
  document.getElementById('btnSync').addEventListener('click', () => loadTabData(st.tab));

  document.getElementById('stockroomNav').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-nav]');
    if (btn) loadTabData(btn.dataset.nav);
  });

  const main = document.getElementById('stockroomMain');

  main.addEventListener('click', async (e) => {
    const pgBtn = e.target.closest('[data-pg-go]');
    if (pgBtn) {
      const [prefix, pStr] = pgBtn.dataset.pgGo.split(':');
      const p = parseInt(pStr, 10) || 0;
      if (prefix === 'cntHist') st.cnt.hPage = p;
      else st[prefix].page = p;
      renderActiveView();
      return;
    }

    const actBtn = e.target.closest('[data-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    const kind = actBtn.dataset.kind;

    try {
      if (act === 'reset-ov') {
        st.ov.q = ''; st.ov.status = ''; st.ov.page = 0;
        renderActiveView();
      } else if (act === 'reset-prc') {
        st.prc.q = ''; st.prc.productId = ''; st.prc.activeFilter = ''; st.prc.page = 0;
        renderActiveView();
      } else if (act === 'add-line') {
        st[kind].form.lines.push({ productId: '', priceTierId: '', qty: '' });
        renderActiveView();
      } else if (act === 'del-line') {
        const idx = parseInt(actBtn.dataset.idx, 10);
        st[kind].form.lines.splice(idx, 1);
        if (!st[kind].form.lines.length) st[kind].form.lines.push({ productId: '', priceTierId: '', qty: '' });
        renderActiveView();
      } else if (act === 'save-doc') {
        const f = st[kind].form;
        if (kind === 'in') {
          const lines = f.lines.filter((l) => l.productId && Number(l.qty) > 0)
            .map((l) => ({ productId: l.productId, qty: parseInt(l.qty, 10) }));
          const r = await useCases.postStockIn({ date: f.date, refType: f.refType, refNo: f.refNo, supplier: f.party, lines });
          toast(`Received (${r.items} items) under ${r.refNo}`);
        } else {
          const withProd = f.lines.filter((l) => l.productId);
          if (!withProd.length) throw new Error('Add at least one product line');
          const missingPrice = withProd.find((l) => !l.priceTierId);
          if (missingPrice) throw new Error('Select a price tier first for every product before saving stock out');
          const lines = withProd.filter((l) => Number(l.qty) > 0)
            .map((l) => ({ productId: l.productId, priceTierId: l.priceTierId, qty: parseInt(l.qty, 10) }));
          if (!lines.length) throw new Error('Enter a positive quantity for at least one item');
          const r = await useCases.postStockOut({ date: f.date, refType: f.refType, refNo: f.refNo, issuedTo: f.party, reason: f.reason, lines });
          toast(`Issued (${r.items} items · ${formatMoney(r.totalAmount)}) under ${r.refNo}`);
        }
        st[kind].form = blankDocForm(kind);
        await loadTabData(kind);
      } else if (act === 'post-count') {
        const by = (document.getElementById('cntBy')?.value || '').trim();
        const counts = Object.entries(st.cnt.counts)
          .filter(([, v]) => v !== '' && v !== undefined)
          .map(([productId, v]) => ({ productId, countedQty: parseInt(v, 10) }));
        const res = await useCases.postDailyCount({ date: st.cnt.date, countedBy: by, counts });
        st.cnt.counts = {};
        toast(res.itemsAdjusted ? `${res.itemsAdjusted} adjustment(s) posted (${res.refNo})` : 'Count matches system — no adjustments needed');
        await loadTabData('cnt');
      } else if (act === 'add-np-tier') {
        st.prd.form.tiers.push({ tierName: 'Wholesale', minQty: '10', price: '' });
        renderActiveView();
      } else if (act === 'del-np-tier') {
        const idx = parseInt(actBtn.dataset.idx, 10);
        st.prd.form.tiers.splice(idx, 1);
        renderActiveView();
      } else if (act === 'add-prod') {
        const tiers = (st.prd.form.tiers || [])
          .filter((t) => t.tierName && t.tierName.trim() && t.price !== '')
          .map((t) => ({
            tierName: t.tierName.trim(),
            minQty: parseInt(t.minQty || '1', 10),
            price: parseFloat(t.price),
            currency: 'PHP',
            active: true
          }));
        const created = await useCases.createProduct({
          sku: document.getElementById('npSku').value.trim(),
          name: document.getElementById('npName').value.trim(),
          unit: document.getElementById('npUnit').value.trim(),
          reorderLevel: parseInt(document.getElementById('npMin').value || '0', 10),
          openingQty: parseInt(document.getElementById('npOpen').value || '0', 10),
          unitCost: parseFloat(document.getElementById('npCost').value || '0'),
          defaultPrice: parseFloat(document.getElementById('npPrice').value || '0'),
          prices: tiers
        });
        st.prd.form = blankProductForm();
        toast(`Added product ${created.sku} with ${created.prices.length} tier(s)`);
        await loadTabData('prd');
      } else if (act === 'open-pricing') {
        const pid = actBtn.dataset.pid;
        const p = st.products.find((x) => x.id === pid);
        if (p) {
          st.prc.baseForm = { productId: p.id, unitCost: String(p.unitCost ?? 0), defaultPrice: String(p.defaultPrice ?? 0) };
          st.prc.tierForm = { ...blankTierForm(), productId: p.id };
          st.prc.productId = p.id;
          st.prc.page = 0;
        }
        await loadTabData('prc');
      } else if (act === 'save-base-pricing') {
        const bf = st.prc.baseForm;
        const updated = await useCases.updateProductPricing(bf.productId, {
          unitCost: parseFloat(bf.unitCost || '0'),
          defaultPrice: parseFloat(bf.defaultPrice || '0')
        });
        toast(`Updated pricing for ${updated.sku} (Cost ${formatMoney(updated.unitCost)}, Price ${formatMoney(updated.defaultPrice)})`);
        await loadTabData('prc');
      } else if (act === 'save-tier') {
        const tf = st.prc.tierForm;
        const payload = {
          tierName: tf.tierName.trim(),
          minQty: parseInt(tf.minQty || '1', 10),
          price: parseFloat(tf.price),
          currency: tf.currency || 'PHP',
          active: tf.active !== false,
          isDefault: Boolean(tf.isDefault)
        };
        if (tf.editingId) {
          const res = await useCases.updateProductPrice(tf.productId, tf.editingId, payload);
          toast(`Updated tier ${res.tierName} for ${res.sku}`);
        } else {
          const res = await useCases.addProductPrice(tf.productId, payload);
          toast(`Added tier ${res.tierName} (${formatMoney(res.price, res.currency)}) for ${res.sku}`);
        }
        st.prc.tierForm = { ...blankTierForm(), productId: tf.productId };
        await loadTabData('prc');
      } else if (act === 'cancel-tier-edit') {
        st.prc.tierForm = { ...blankTierForm(), productId: st.prc.tierForm.productId };
        renderActiveView();
      } else if (act === 'edit-tier') {
        const t = st.prices.find((x) => x.id === actBtn.dataset.tid);
        if (t) {
          st.prc.tierForm = {
            editingId: t.id,
            productId: t.productId,
            tierName: t.tierName,
            minQty: String(t.minQty),
            price: String(t.price),
            currency: t.currency || 'PHP',
            active: t.active,
            isDefault: Boolean(t.isDefault)
          };
          renderActiveView();
        }
      } else if (act === 'set-default-tier') {
        const t = st.prices.find((x) => x.id === actBtn.dataset.tid);
        if (t) {
          await useCases.updateProductPrice(t.productId, t.id, { isDefault: true });
          toast(`${t.tierName} is now the Default price for ${t.sku}`);
          await loadTabData('prc');
        }
      } else if (act === 'toggle-tier') {
        const t = st.prices.find((x) => x.id === actBtn.dataset.tid);
        if (t) {
          await useCases.updateProductPrice(t.productId, t.id, { active: !t.active });
          toast(`${t.tierName} for ${t.sku} is now ${!t.active ? 'Active' : 'Inactive'}`);
          await loadTabData('prc');
        }
      } else if (act === 'del-tier') {
        await useCases.deleteProductPrice(actBtn.dataset.pid, actBtn.dataset.tid);
        toast('Deleted price tier');
        await loadTabData('prc');
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.pgSize) {
      const sz = parseInt(t.value, 10) || 10;
      if (t.dataset.pgSize === 'cntHist') { st.cnt.hSize = sz; st.cnt.hPage = 0; }
      else { st[t.dataset.pgSize].size = sz; st[t.dataset.pgSize].page = 0; }
      renderActiveView();
    } else if (t.id === 'ovDate') {
      st.ov.date = t.value; st.ov.page = 0; loadTabData('ov');
    } else if (t.id === 'ovStatus') {
      st.ov.status = t.value; st.ov.page = 0; renderActiveView();
    } else if (t.id === 'cntDate') {
      st.cnt.date = t.value; st.cnt.counts = {}; loadTabData('cnt');
    } else if (t.id === 'ledPid') {
      st.led.productId = t.value; st.led.page = 0; loadTabData('led');
    } else if (t.id === 'ledFrom') {
      st.led.from = t.value; st.led.page = 0; loadTabData('led');
    } else if (t.id === 'ledTo') {
      st.led.to = t.value; st.led.page = 0; loadTabData('led');
    } else if (t.id === 'prdStatus') {
      st.prd.status = t.value; st.prd.page = 0; renderActiveView();
    } else if (t.id === 'prcBasePid') {
      const p = st.products.find((x) => x.id === t.value);
      st.prc.baseForm = {
        productId: t.value,
        unitCost: p ? String(p.unitCost ?? 0) : '',
        defaultPrice: p ? String(p.defaultPrice ?? 0) : ''
      };
      renderActiveView();
    } else if (t.id === 'prcTierPid') {
      st.prc.tierForm.productId = t.value;
      renderActiveView();
    } else if (t.id === 'prcTierCurrency') {
      st.prc.tierForm.currency = t.value;
    } else if (t.id === 'prcTierDefault') {
      st.prc.tierForm.isDefault = t.checked;
    } else if (t.id === 'prcFilterPid') {
      st.prc.productId = t.value; st.prc.page = 0; renderActiveView();
    } else if (t.id === 'prcFilterActive') {
      st.prc.activeFilter = t.value; st.prc.page = 0; renderActiveView();
    } else if (t.dataset.docField) {
      const [k, field] = t.dataset.docField.split(':');
      st[k].form[field] = t.value;
    } else if (t.dataset.lineProd) {
      const [k, idx] = t.dataset.lineProd.split(':');
      st[k].form.lines[Number(idx)].productId = t.value;
      st[k].form.lines[Number(idx)].priceTierId = '';
      st[k].form.lines[Number(idx)].qty = '';
      renderActiveView();
    } else if (t.dataset.lineTier !== undefined) {
      const idx = Number(t.dataset.lineTier);
      st.out.form.lines[idx].priceTierId = t.value;
      renderActiveView();
    }
  });

  main.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ovQ') {
      st.ov.q = t.value; st.ov.page = 0; renderActiveView();
      const el = document.getElementById('ovQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    } else if (t.dataset.docField) {
      const [k, field] = t.dataset.docField.split(':');
      st[k].form[field] = t.value;
    } else if (t.dataset.lineQty) {
      const [k, idxStr] = t.dataset.lineQty.split(':');
      const idx = Number(idxStr);
      st[k].form.lines[idx].qty = t.value;
      if (k === 'out') {
        const prodMap = Object.fromEntries(st.products.map((p) => [p.id, p]));
        let grandTotal = 0;
        st.out.form.lines.forEach((line, i) => {
          const pr = prodMap[line.productId];
          const tier = pr ? (pr.prices || []).find((x) => x.id === line.priceTierId) : null;
          const qn = Number(line.qty) > 0 ? Number(line.qty) : 0;
          const lt = tier && qn > 0 ? Number(tier.price) * qn : 0;
          grandTotal += lt;
          if (i === idx && pr && tier) {
            const sumEl = main.querySelector(`[data-line-summary="${idx}"]`);
            if (sumEl) {
              sumEl.innerHTML = `<strong>${formatMoney(lt, tier.currency)}</strong> · on hand ${formatNum(pr.onHand)} ${esc(pr.unit)}`;
            }
          }
        });
        const gtEl = document.getElementById('outGrandTotal');
        if (gtEl) gtEl.textContent = formatMoney(grandTotal);
      }
    } else if (t.dataset.docSearch) {
      const k = t.dataset.docSearch;
      st[k].q = t.value; st[k].page = 0; renderActiveView();
      const el = document.getElementById('docFilterQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    } else if (t.dataset.cntQty) {
      const pid = t.dataset.cntQty;
      st.cnt.counts[pid] = t.value;
      const balRows = (st.cnt.balData && st.cnt.balData.rows) || [];
      let countedCount = 0;
      let varianceCount = 0;
      for (const r of balRows) {
        const raw = st.cnt.counts[r.productId];
        const has = raw !== undefined && raw !== '';
        const diff = has ? Number(raw) - r.ending : 0;
        if (has) countedCount++;
        if (has && diff !== 0) varianceCount++;
        if (r.productId === pid) {
          const varCell = main.querySelector(`[data-cnt-var="${pid}"]`);
          if (varCell) {
            varCell.className = `num ${diff < 0 ? 'neg' : diff > 0 ? 'pos' : ''}`;
            varCell.textContent = has ? `${diff > 0 ? '+' : ''}${formatNum(diff)}` : '—';
          }
        }
      }
      const sumEl = document.getElementById('cntSummary');
      if (sumEl) {
        sumEl.innerHTML = `Counted <strong>${countedCount}</strong> of ${balRows.length} items · <strong>${varianceCount}</strong> with differences`;
      }
    } else if (t.id === 'cntBy') {
      st.cnt.by = t.value;
    } else if (t.id === 'ledQ') {
      st.led.q = t.value; st.led.page = 0;
      clearTimeout(st._ledTimer);
      st._ledTimer = setTimeout(() => loadTabData('led'), 250);
    } else if (t.id === 'prdQ') {
      st.prd.q = t.value; st.prd.page = 0; renderActiveView();
      const el = document.getElementById('prdQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    } else if (['npSku', 'npName', 'npUnit', 'npMin', 'npOpen', 'npCost', 'npPrice'].includes(t.id)) {
      const map = { npSku: 'sku', npName: 'name', npUnit: 'unit', npMin: 'reorderLevel', npOpen: 'openingQty', npCost: 'unitCost', npPrice: 'defaultPrice' };
      st.prd.form[map[t.id]] = t.value;
      if (t.id === 'npCost' || t.id === 'npPrice') {
        const prev = document.getElementById('npMarginPreview');
        if (prev) {
          prev.innerHTML = Number(st.prd.form.defaultPrice) > 0
            ? `Estimated default margin: ${marginBadgeHtml(computeMarginPct(st.prd.form.unitCost, st.prd.form.defaultPrice))}`
            : '';
        }
      }
    } else if (t.dataset.npTier) {
      const [idx, field] = t.dataset.npTier.split(':');
      st.prd.form.tiers[Number(idx)][field] = t.value;
    } else if (t.id === 'prcBaseCost' || t.id === 'prcBasePrice') {
      if (t.id === 'prcBaseCost') st.prc.baseForm.unitCost = t.value;
      else st.prc.baseForm.defaultPrice = t.value;
      const mEl = document.getElementById('prcBaseMargin');
      if (mEl) mEl.innerHTML = marginBadgeHtml(computeMarginPct(st.prc.baseForm.unitCost, st.prc.baseForm.defaultPrice));
    } else if (t.id === 'prcTierName') {
      st.prc.tierForm.tierName = t.value;
    } else if (t.id === 'prcTierMinQty') {
      st.prc.tierForm.minQty = t.value;
    } else if (t.id === 'prcTierPrice') {
      st.prc.tierForm.price = t.value;
      const prod = st.products.find((x) => x.id === st.prc.tierForm.productId);
      const mEl = document.getElementById('prcTierMargin');
      if (mEl && prod) mEl.innerHTML = marginBadgeHtml(computeMarginPct(prod.unitCost, st.prc.tierForm.price));
    } else if (t.id === 'prcQ') {
      st.prc.q = t.value; st.prc.page = 0; renderActiveView();
      const el = document.getElementById('prcQ'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
  });
}

async function bootstrapSignedIn() {
  st.user = await useCases.getCurrentUser();
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  document.getElementById('btnLogout').classList.remove('hidden');
  document.getElementById('btnSync').classList.remove('hidden');

  const roles = (st.user.roles || []).map((r) => r.name).join(', ') || 'none';
  const badge = document.getElementById('userBadge');
  badge.textContent = `${st.user.email} · [${roles}]`;
  badge.classList.remove('hidden');

  if (!st.cnt.by) st.cnt.by = st.user.name || st.user.email;
  await loadTabData(firstAllowedTab(st.user));
}

async function init() {
  try {
    const cfg = await (await fetch('/config.json')).json();
    if (cfg.gatewayUrl) st.gatewayUrl = cfg.gatewayUrl;
  } catch {}
  document.getElementById('gwUrlLabel').textContent = st.gatewayUrl;

  const gatewayClient = createGatewayClient({
    gatewayUrl: st.gatewayUrl,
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
    try { await bootstrapSignedIn(); return; } catch {}
  }
  clearSessionUi();
}

init();
