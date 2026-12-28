/* =====================================================================
   Relay — 6-Store Real-Time Product Tracker Client
   ===================================================================== */

(() => {
  'use strict';

  const TODAY_REF = new Date();
  function localTodayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const STATUS_META = {
    pending:    { label: 'Pending',       dot: 'dot-pending' },
    dispatched: { label: 'Dispatched',    dot: 'dot-dispatched' },
    in_transit: { label: 'In Transit',    dot: 'dot-transit' },
    delayed:    { label: 'Delayed / Hold',dot: 'dot-delayed' },
    delivered:  { label: 'Delivered',     dot: 'dot-delivered' }
  };

  const NOTE_TAGS = ['Transfer Ready', 'Condition', 'Delay', 'Customer Hold', 'Verified'];

  const AVATAR_COLORS = ['#1B4D7A', '#2F6F5E', '#8C5A2B', '#9A3D4B', '#3D5A80', '#5B6270'];
  const DEFAULT_NAMES = ['Jordan Ellis', 'Elena Morales', 'Marcus Chen', 'Priya Nair', 'Devon Brooks', 'Hannah Sato'];

  // ------------------------------------------------------------------
  // Per-tab User Identity (sessionStorage so 2 tabs act as 2 users)
  // ------------------------------------------------------------------
  function getOrCreateUser() {
    const key = 'relay_user_profile_v1';
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch {}
    const pick = Math.floor(Math.random() * DEFAULT_NAMES.length);
    const user = {
      id: 'usr_' + Math.random().toString(36).slice(2, 10),
      name: DEFAULT_NAMES[pick],
      role: 'Store Lead',
      store: ['DTN', 'NOR', 'WST', 'EST', 'HTH', 'BAY'][pick],
      color: AVATAR_COLORS[pick]
    };
    try {
      sessionStorage.setItem(key, JSON.stringify(user));
    } catch {}
    return user;
  }

  function saveUserLocal(user) {
    try {
      sessionStorage.setItem('relay_user_profile_v1', JSON.stringify(user));
    } catch {}
  }

  // ------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------
  const state = {
    clientId: 'cli_' + Math.random().toString(36).slice(2, 10),
    user: getOrCreateUser(),
    stores: [],
    products: [],
    presence: [],
    activeView: 'transfers',
    filters: {
      search: '',
      origin: 'all',
      current: 'all',
      target: 'all',
      status: 'all',
      sort: 'updated_desc'
    },
    selectedProductId: null,
    feedFilter: 'all', // all | note | system
    selectedNoteTag: 'Condition',
    mapSelection: { type: 'network', id: null }, // network | store | route
    flashingIds: new Set(),
    connected: false,
    draggedProductId: null
  };

  let eventSource = null;
  let reconnectTimer = null;

  // ------------------------------------------------------------------
  // DOM Helpers
  // ------------------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return String(name || '?').slice(0, 2).toUpperCase();
  }

  function getStore(id) {
    return state.stores.find((s) => s.id === id) || {
      id, code: id || '—', name: id || 'Unknown', shortName: id || '—', color: '#5B6270', district: '', manager: '', capacity: 40
    };
  }

  function formatShortDate(isoDate) {
    if (!isoDate) return '—';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function getDateUrgency(product) {
    if (product.status === 'delivered') {
      return { text: 'Arrived at target', cls: 'ok' };
    }
    if (!product.targetDate) return { text: 'No due date', cls: 'muted' };
    const [y, m, d] = product.targetDate.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const today = new Date(TODAY_REF.getFullYear(), TODAY_REF.getMonth(), TODAY_REF.getDate());
    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { text: `${Math.abs(diffDays)}d overdue`, cls: 'overdue' };
    if (diffDays === 0) return { text: 'Due today', cls: 'soon' };
    if (diffDays === 1) return { text: 'Due tomorrow', cls: 'soon' };
    return { text: `In ${diffDays} days`, cls: 'muted' };
  }

  function formatRelativeTime(isoString) {
    if (!isoString) return '—';
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.round(diffHr / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(isoString).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function formatDateTime(isoString) {
    if (!isoString) return '';
    return new Date(isoString).toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  }

  function showToast(message, color = 'var(--emerald)') {
    const container = $('#toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="toast-dot" style="background:${esc(color)}"></span><span>${esc(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 240);
    }, 3600);
  }

  function triggerRowFlash(productId) {
    state.flashingIds.add(productId);
    setTimeout(() => {
      state.flashingIds.delete(productId);
      $$(`[data-product-id="${productId}"]`).forEach((el) => el.classList.remove('row-flash'));
    }, 2300);
  }

  // ------------------------------------------------------------------
  // Theme
  // ------------------------------------------------------------------
  function initTheme() {
    let theme = 'light';
    try {
      theme = localStorage.getItem('relay_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } catch {}
    document.documentElement.setAttribute('data-theme', theme);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('relay_theme', next); } catch {}
    renderRouteMap();
  }

  // ------------------------------------------------------------------
  // API & Real-Time SSE Sync
  // ------------------------------------------------------------------
  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  const NORTH_TO_SOUTH_ORDER = ['janesville', 'rockford', 'meads', 'peoria', 'normal', 'champaign'];
  function storeNorthSouthRank(store) {
    const tokens = [store?.name, store?.shortName, store?.code]
      .map((v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
    const aliases = [
      ['janesville', 'jane'],
      ['rockford', 'rock'],
      ['meads', 'mead'],
      ['peoria'],
      ['normal'],
      ['champaign', 'champ']
    ];
    for (let i = 0; i < aliases.length; i++) {
      if (aliases[i].some((a) => tokens.some((t) => t.startsWith(a) || t.includes(a)))) return i;
    }
    return NORTH_TO_SOUTH_ORDER.length + (Number(store?.sortOrder) || 99);
  }
  function sortStoresNorthToSouth(list) {
    return [...(list || [])].sort((a, b) => storeNorthSouthRank(a) - storeNorthSouthRank(b));
  }

  function connectSSE() {
    if (eventSource) {
      try { eventSource.close(); } catch {}
    }
    const q = new URLSearchParams({
      clientId: state.clientId,
      userId: state.user.id,
      name: state.user.name,
      role: state.user.role,
      store: state.user.store,
      color: state.user.color
    });
    eventSource = new EventSource(`/api/events?${q.toString()}`);

    eventSource.addEventListener('open', () => {
      state.connected = true;
      updateSyncBadge();
    });

    eventSource.addEventListener('init', (e) => {
      const payload = JSON.parse(e.data);
      state.stores = sortStoresNorthToSouth(payload.stores || []);
      state.products = payload.products || [];
      state.presence = payload.presence || [];
      state.connected = true;
      populateStoreSelects();
      updateSyncBadge();
      renderAll();
    });

    eventSource.addEventListener('presence', (e) => {
      const payload = JSON.parse(e.data);
      state.presence = payload.users || [];
      renderPresence();
      if (state.selectedProductId) renderLiveViewerBanner();
    });

    eventSource.addEventListener('product_created', (e) => {
      const payload = JSON.parse(e.data);
      if (!state.products.some((p) => p.id === payload.product.id)) {
        state.products.unshift(payload.product);
      }
      if (payload.clientId !== state.clientId) {
        triggerRowFlash(payload.product.id);
        showToast(payload.summary, payload.actorColor || 'var(--accent)');
      }
      renderAll();
    });

    eventSource.addEventListener('product_updated', (e) => {
      const payload = JSON.parse(e.data);
      const idx = state.products.findIndex((p) => p.id === payload.product.id);
      if (idx !== -1) state.products[idx] = payload.product;
      else state.products.unshift(payload.product);

      if (payload.clientId !== state.clientId) {
        triggerRowFlash(payload.product.id);
        if (payload.summary) showToast(payload.summary, payload.actorColor || 'var(--accent)');
      }
      renderAll();
      if (state.selectedProductId === payload.product.id) {
        renderDrawerContent(payload.product, payload.clientId !== state.clientId);
      }
    });

    eventSource.addEventListener('product_deleted', (e) => {
      const payload = JSON.parse(e.data);
      state.products = state.products.filter((p) => p.id !== payload.id);
      if (state.selectedProductId === payload.id) {
        closeDrawer();
      }
      if (payload.clientId !== state.clientId && payload.summary) {
        showToast(payload.summary, 'var(--rust)');
      }
      renderAll();
    });

    eventSource.addEventListener('stores_updated', (e) => {
      const payload = JSON.parse(e.data);
      state.stores = sortStoresNorthToSouth(payload.stores || state.stores);
      populateStoreSelects();
      renderAll();
      if (payload.clientId !== state.clientId && payload.summary) {
        showToast(payload.summary, 'var(--accent)');
      }
    });

    eventSource.onerror = () => {
      state.connected = false;
      updateSyncBadge();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (!state.connected) connectSSE();
      }, 8000);
    };
  }

  function updateSyncBadge() {
    const el = $('#syncIndicator');
    const lbl = $('#syncLabel');
    const banner = $('#connectionErrorBanner');
    const bannerMsg = $('#connectionErrorMsg');
    const st = window.__relayGetConfigStatus ? window.__relayGetConfigStatus() : { mode: 'local', lastError: null };
    if (state.connected) {
      el.classList.remove('reconnecting');
      lbl.textContent = st.mode === 'supabase' ? 'Live' : 'Demo';
      if (banner) banner.classList.add('hidden');
    } else {
      el.classList.add('reconnecting');
      lbl.textContent = st.lastError ? 'Offline' : 'Syncing…';
      if (banner && st.lastError) {
        if (bannerMsg) bannerMsg.textContent = st.lastError;
        banner.classList.remove('hidden');
      }
    }
  }

  async function pushPresence(viewingProductId = state.selectedProductId) {
    try {
      await api('/api/presence', {
        method: 'POST',
        body: JSON.stringify({
          clientId: state.clientId,
          ...state.user,
          viewingProductId
        })
      });
    } catch {}
  }

  // ------------------------------------------------------------------
  // Populate Store Dropdowns
  // ------------------------------------------------------------------
  function populateStoreSelects() {
    const filterIds = ['filterOrigin', 'filterCurrent', 'filterTarget'];
    filterIds.forEach((id) => {
      const sel = $(`#${id}`);
      const prev = sel.value || 'all';
      sel.innerHTML = `<option value="all">All stores</option>` +
        state.stores.map((s) => `<option value="${esc(s.id)}">${esc(s.code)} · ${esc(s.shortName)}</option>`).join('');
      sel.value = state.stores.some((s) => s.id === prev) ? prev : 'all';
    });

    const formIds = ['fOrigin', 'fCurrent', 'fTarget', 'pStore'];
    formIds.forEach((id) => {
      const sel = $(`#${id}`);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = state.stores.map((s) => `<option value="${esc(s.id)}">${esc(s.code)} · ${esc(s.shortName)}</option>`).join('');
      if (prev && state.stores.some((s) => s.id === prev)) {
        sel.value = prev;
      }
    });
    updateModalRoutePreview();
  }

  // ------------------------------------------------------------------
  // Filtering & Sorting
  // ------------------------------------------------------------------
  function getFilteredProducts() {
    const { search, origin, current, target, status, sort } = state.filters;
    const q = search.trim().toLowerCase();

    let list = state.products.filter((p) => {
      if (origin !== 'all' && p.originalLocation !== origin) return false;
      if (current !== 'all' && p.currentLocation !== current) return false;
      if (target !== 'all' && p.targetLocation !== target) return false;
      if (status !== 'all' && p.status !== status) return false;
      if (q) {
        const hay = [
          p.name, p.sku, p.pinnedNote, p.updatedBy,
          getStore(p.originalLocation).name,
          getStore(p.currentLocation).name,
          getStore(p.targetLocation).name,
          p.originalLocation, p.currentLocation, p.targetLocation,
          ...p.notes.map((n) => n.text)
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const prioRank = { urgent: 3, high: 2, normal: 1 };
    list = [...list].sort((a, b) => {
      switch (sort) {
        case 'target_asc':
          return String(a.targetDate || '9999').localeCompare(String(b.targetDate || '9999'));
        case 'ship_desc':
          return String(b.shipDate || '').localeCompare(String(a.shipDate || ''));
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'priority_desc':
          return (prioRank[b.priority] || 1) - (prioRank[a.priority] || 1) ||
                 String(b.updatedAt).localeCompare(String(a.updatedAt));
        case 'updated_desc':
        default:
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      }
    });
    return list;
  }

  function countActiveFilters() {
    let n = 0;
    if (state.filters.origin !== 'all') n++;
    if (state.filters.current !== 'all') n++;
    if (state.filters.target !== 'all') n++;
    if (state.filters.status !== 'all') n++;
    if (state.filters.search.trim()) n++;
    return n;
  }

  // ------------------------------------------------------------------
  // Render All
  // ------------------------------------------------------------------
  function renderAll() {
    renderPresence();
    renderMetrics();
    renderFilterState();
    const filtered = getFilteredProducts();
    renderTransfersLedger(filtered);
    renderMobileCards(filtered);
    renderRouteMap();
    renderStoreDirectory();
    renderStoreBoard(filtered);
  }

  function renderPresence() {
    const stack = $('#presenceAvatars');
    const onlineList = $('#onlineUsersList');
    const badge = $('#onlineCountBadge');

    const users = state.presence.length ? state.presence : [{
      clientId: state.clientId,
      ...state.user,
      viewingProductId: state.selectedProductId
    }];

    const shown = users.slice(0, 4);
    const extra = users.length - shown.length;
    stack.innerHTML =
      shown.map((u) => `<span class="avatar-dot" style="background:${esc(u.color)}" title="${esc(u.name)} (${esc(u.store)})">${esc(initials(u.name))}</span>`).join('') +
      (extra > 0 ? `<span class="avatar-dot avatar-overflow">+${extra}</span>` : '');

    badge.textContent = `${users.length} active`;
    onlineList.innerHTML = users.map((u) => {
      const isMe = u.clientId === state.clientId;
      const viewing = u.viewingProductId
        ? state.products.find((p) => p.id === u.viewingProductId)?.name
        : null;
      return `
        <div class="online-row">
          <span class="avatar-dot" style="margin-left:0;background:${esc(u.color)}">${esc(initials(u.name))}</span>
          <div class="online-info">
            <div class="online-name">${esc(u.name)} ${isMe ? '<span style="font-size:10px;color:var(--ink-faint);font-weight:500;">(you)</span>' : ''}</div>
            <div class="online-meta">${esc(u.role)} · ${esc(getStore(u.store).shortName)}${viewing ? ` · Viewing ${esc(viewing)}` : ''}</div>
          </div>
          <span class="dot dot-delivered" title="Online"></span>
        </div>`;
    }).join('');
  }

  function renderMetrics() {
    const all = state.products;
    const totalUnits = all.reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
    const count = (st) => all.filter((p) => p.status === st).length;
    const overdue = all.filter((p) => {
      if (p.status === 'delivered' || !p.targetDate) return false;
      const [y, m, d] = p.targetDate.split('-').map(Number);
      const t = new Date(y, m - 1, d);
      const today = new Date(TODAY_REF.getFullYear(), TODAY_REF.getMonth(), TODAY_REF.getDate());
      return t < today;
    }).length;

    $('#statTotal').textContent = all.length;
    $('#statUnits').textContent = `${totalUnits} total qty`;
    $('#statTransit').textContent = count('in_transit');
    $('#statDelayed').textContent = count('delayed');
    $('#statOverdue').textContent = overdue > 0 ? `${overdue} past target date` : 'all on schedule';
    $('#statDispatched').textContent = count('dispatched');
    $('#statPending').textContent = count('pending');
    $('#statDelivered').textContent = count('delivered');

    $$('.metric-cell').forEach((cell) => {
      cell.classList.toggle('active', cell.dataset.statusFilter === state.filters.status);
    });
  }

  function renderFilterState() {
    const n = countActiveFilters();
    $('#clearFiltersBtn').classList.toggle('hidden', n === 0);
    const badge = $('#mobileFilterBadge');
    badge.classList.toggle('hidden', n === 0);
    badge.textContent = String(n);
  }

  // ------------------------------------------------------------------
  // Inline Route Visualizer Component
  // ------------------------------------------------------------------
  function buildRouteVizHTML(p) {
    const orig = getStore(p.originalLocation);
    const curr = getStore(p.currentLocation);
    const targ = getStore(p.targetLocation);

    let pos = 50; // intermediate store
    if (p.currentLocation === p.targetLocation) pos = 100;
    else if (p.currentLocation === p.originalLocation) pos = 0;

    const railCls = p.status === 'delivered' || pos === 100
      ? 'is-delivered'
      : p.status === 'delayed'
        ? 'is-delayed'
        : '';

    const currDesc = pos === 100
      ? `At target: <strong>${esc(curr.shortName)}</strong>`
      : pos === 0
        ? `At origin: <strong>${esc(curr.shortName)}</strong>`
        : `Currently at <strong>${esc(curr.shortName)}</strong>`;

    return `
      <div class="route-viz">
        <div class="route-track">
          <span class="store-code-pill" title="Original: ${esc(orig.name)}">
            <i class="swatch" style="background:${esc(orig.color)}"></i>${esc(orig.code)}
          </span>
          <div class="route-rail">
            <div class="route-rail-fill ${railCls}" style="width:${pos}%"></div>
            <div class="route-rail-node ${railCls}" style="left:${pos}%" title="Current: ${esc(curr.name)}"></div>
          </div>
          <span class="store-code-pill ${pos === 100 ? 'is-target-reached' : ''}" title="Target: ${esc(targ.name)}">
            <i class="swatch" style="background:${pos === 100 ? 'var(--emerald)' : esc(targ.color)}"></i>${esc(targ.code)}
          </span>
        </div>
        <div class="route-subline">
          <span class="route-current-label">${currDesc}</span>
        </div>
      </div>`;
  }

  function statusPillHTML(status) {
    const meta = STATUS_META[status] || STATUS_META.pending;
    return `<span class="status-pill status-${esc(status)}"><i class="dot ${meta.dot}"></i>${esc(meta.label)}</span>`;
  }

  // ------------------------------------------------------------------
  // View 1A: Desktop Table Ledger
  // ------------------------------------------------------------------
  function renderTransfersLedger(products) {
    const body = $('#ledgerBody');
    const empty = $('#emptyState');
    const tableScroll = $('.table-scroll');

    if (!products.length) {
      body.innerHTML = '';
      empty.classList.remove('hidden');
      tableScroll.style.display = 'none';
      return;
    }

    empty.classList.add('hidden');
    if (window.innerWidth > 900) tableScroll.style.display = 'block';

    body.innerHTML = products.map((p) => {
      const urg = getDateUrgency(p);
      const userNotes = p.notes.filter((n) => n.type === 'note');
      const latestNote = userNotes[userNotes.length - 1];
      const snippet = p.pinnedNote || (latestNote ? latestNote.text : '');
      const flashCls = state.flashingIds.has(p.id) ? 'row-flash' : '';
      const otherViewers = state.presence.filter(
        (u) => u.clientId !== state.clientId && u.viewingProductId === p.id
      );

      return `
        <tr data-product-id="${esc(p.id)}" class="${flashCls}">
          <td>
            <div class="product-title-line">
              <span class="product-name">${esc(p.name)}</span>
            </div>
            <div class="product-meta">
              ${p.sku ? `<span class="sku-tag">${esc(p.sku)}</span>` : ''}
              ${p.priority === 'urgent' ? '<span class="priority-pip priority-urgent">Urgent</span>' : ''}
              ${p.priority === 'high' ? '<span class="priority-pip priority-high">High</span>' : ''}
              ${p.priority === 'low' ? '<span class="priority-pip priority-low">Low</span>' : ''}
              ${otherViewers.length ? `<span class="viewer-dot-inline">● ${esc(otherViewers[0].name.split(' ')[0])} viewing</span>` : ''}
            </div>
          </td>
          <td>${buildRouteVizHTML(p)}</td>
          <td>
            <span class="qty-val">${esc(p.quantity)}</span>
          </td>
          <td>${statusPillHTML(p.status)}</td>
          <td>
            <div class="dates-stack">
              <span class="date-line"><span class="dt-lbl">Ship</span> ${esc(formatShortDate(p.shipDate))}</span>
              ${p.targetDate
                ? `<span class="date-line"><span class="dt-lbl">Due</span> ${esc(formatShortDate(p.targetDate))}</span>`
                : `<span class="date-line"><span class="dt-lbl">Due</span> <span style="color:var(--ink-faint)">None</span></span>`}
              <span class="date-urgency ${urg.cls}">${esc(urg.text)}</span>
            </div>
          </td>
          <td>
            <div class="note-preview-cell">
              ${snippet
                ? `<span class="note-snippet">${esc(snippet)}</span>`
                : `<span class="note-snippet" style="color:var(--ink-faint);font-style:italic;">No notes yet</span>`}
              <span class="note-meta-pill">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                ${userNotes.length} ${userNotes.length === 1 ? 'note' : 'notes'}
              </span>
            </div>
          </td>
          <td>
            <div class="updated-cell">
              ${esc(formatRelativeTime(p.updatedAt))}
              <span class="updated-by">${esc(p.updatedBy || '—')}</span>
            </div>
          </td>
          <td class="col-actions">
            <button class="icon-btn-subtle" aria-label="Open details for ${esc(p.name)}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </td>
        </tr>`;
    }).join('');

    $$('#ledgerBody tr').forEach((row) => {
      row.addEventListener('click', () => openDrawer(row.dataset.productId));
    });
  }

  // ------------------------------------------------------------------
  // View 1B: Mobile Ledger Cards
  // ------------------------------------------------------------------
  function renderMobileCards(products) {
    const container = $('#mobileLedgerList');
    if (!products.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = products.map((p) => {
      const orig = getStore(p.originalLocation);
      const curr = getStore(p.currentLocation);
      const targ = getStore(p.targetLocation);
      const urg = getDateUrgency(p);
      const userNotes = p.notes.filter((n) => n.type === 'note');
      const snippet = p.pinnedNote || (userNotes[userNotes.length - 1]?.text || '');
      const flashCls = state.flashingIds.has(p.id) ? 'row-flash' : '';
      const pos = p.currentLocation === p.targetLocation ? 100 : p.currentLocation === p.originalLocation ? 0 : 50;
      const railCls = pos === 100 || p.status === 'delivered' ? 'is-delivered' : p.status === 'delayed' ? 'is-delayed' : '';

      return `
        <article class="m-card ${flashCls}" data-product-id="${esc(p.id)}">
          <div class="m-card-top">
            <div>
              <div class="m-card-title">${esc(p.name)}</div>
              <div class="m-card-sub">
                ${p.sku ? `<span class="sku-tag">${esc(p.sku)}</span><span>·</span>` : ''}
                <span>Qty: ${esc(p.quantity)}</span>
                ${p.priority === 'urgent' ? '<span class="priority-pip priority-urgent">Urgent</span>' : ''}
                ${p.priority === 'high' ? '<span class="priority-pip priority-high">High</span>' : ''}
                ${p.priority === 'low' ? '<span class="priority-pip priority-low">Low</span>' : ''}
              </div>
            </div>
            ${statusPillHTML(p.status)}
          </div>

          <div class="m-route-box">
            <div class="m-route-labels">
              <div class="m-route-col">
                <span>Origin</span>
                <strong>${esc(orig.code)}</strong>
              </div>
              <div class="m-route-col">
                <span>Current</span>
                <strong style="color:var(--accent-text)">${esc(curr.code)}</strong>
              </div>
              <div class="m-route-col">
                <span>Target</span>
                <strong style="${pos === 100 ? 'color:var(--emerald)' : ''}">${esc(targ.code)}</strong>
              </div>
            </div>
            <div class="route-rail">
              <div class="route-rail-fill ${railCls}" style="width:${pos}%"></div>
              <div class="route-rail-node ${railCls}" style="left:${pos}%"></div>
            </div>
          </div>

          <div class="m-dates-row">
            <span>Ship: <strong>${esc(formatShortDate(p.shipDate))}</strong>${p.targetDate ? ` → Due: <strong>${esc(formatShortDate(p.targetDate))}</strong>` : ''}</span>
            <span class="date-urgency ${urg.cls}">${esc(urg.text)}</span>
          </div>

          ${snippet ? `<div class="m-note-box">${esc(snippet)}</div>` : ''}

          <div class="m-card-actions">
            <button class="btn-secondary btn-sm" data-action="open-notes">${userNotes.length} ${userNotes.length === 1 ? 'Note' : 'Notes'}</button>
            <button class="btn-primary btn-sm" data-action="open-detail">Update Location</button>
          </div>
        </article>`;
    }).join('');

    $$('#mobileLedgerList .m-card').forEach((card) => {
      const id = card.dataset.productId;
      card.addEventListener('click', () => openDrawer(id));
    });
  }

  // ------------------------------------------------------------------
  // View 2: Interactive 6-Store SVG Route Map
  // ------------------------------------------------------------------
  function renderRouteMap() {
    const svg = $('#routeMapSvg');
    if (!svg || !state.stores.length) return;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const accent = isDark ? '#63a4de' : '#1b4d7a';
    const emerald = isDark ? '#44c484' : '#157347';
    const rust = isDark ? '#ef746a' : '#b42318';
    const surface = isDark ? '#171b22' : '#ffffff';
    const ink = isDark ? '#eef1f5' : '#14181f';
    const muted = isDark ? '#8a93a3' : '#6c7380';
    const border = isDark ? '#2d3544' : '#d5d0c6';

    // Aggregate route corridors (pair of origin/current -> target)
    const lanes = new Map();
    for (const p of state.products) {
      if (p.originalLocation === p.targetLocation) continue;
      const key = `${p.originalLocation}->${p.targetLocation}`;
      if (!lanes.has(key)) {
        lanes.set(key, {
          key,
          from: p.originalLocation,
          to: p.targetLocation,
          items: [],
          hasDelayed: false,
          hasActive: false,
          allDelivered: true
        });
      }
      const lane = lanes.get(key);
      lane.items.push(p);
      if (p.status === 'delayed') lane.hasDelayed = true;
      if (p.status === 'in_transit' || p.status === 'dispatched') lane.hasActive = true;
      if (p.status !== 'delivered') lane.allDelivered = false;
    }

    const storeCountOnHand = (id) => state.products.filter((p) => p.currentLocation === id).length;
    const storeCountInbound = (id) => state.products.filter((p) => p.targetLocation === id && p.currentLocation !== id && p.status !== 'delivered').length;

    // Curved bay silhouette + architectural rings for tasteful spatial context
    let markup = `
      <defs>
        <marker id="arrowAccent" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${accent}" />
        </marker>
        <marker id="arrowRust" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${rust}" />
        </marker>
        <marker id="arrowEmerald" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${emerald}" />
        </marker>
        <filter id="nodeShadow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000" flood-opacity="${isDark ? '0.45' : '0.11'}" />
        </filter>
      </defs>

      <!-- Subtle topographic shoreline & transit rings -->
      <path d="M 0 40 C 160 22, 340 50, 520 35 C 680 22, 810 14, 960 46 L 960 0 L 0 0 Z" fill="var(--map-water)" />
      <path d="M 960 155 C 905 180, 882 238, 902 308 C 918 362, 938 410, 960 432 L 960 155 Z" fill="var(--map-water)" />
      <path d="M 0 40 C 160 22, 340 50, 520 35 C 680 22, 810 14, 960 46" fill="none" stroke="var(--map-water-line)" stroke-width="1.5" />
      <path d="M 960 155 C 905 180, 882 238, 902 308 C 918 362, 938 410, 960 432" fill="none" stroke="var(--map-water-line)" stroke-width="1.5" />

      <circle cx="495" cy="195" r="145" fill="none" stroke="var(--map-land-ring)" stroke-width="1.2" stroke-dasharray="4 6"/>
      <circle cx="495" cy="195" r="265" fill="none" stroke="var(--map-land-ring)" stroke-width="1.2" stroke-dasharray="4 6"/>
      <circle cx="495" cy="195" r="380" fill="none" stroke="var(--map-land-ring)" stroke-width="1"/>
      <text x="26" y="438" font-family="var(--font-mono)" font-size="11" fill="${muted}" opacity="0.72">RELAY LOGISTICS CORRIDOR · 6 RETAIL LOCATIONS</text>
    `;

    // Draw subtle base mesh connecting adjacent hubs
    const meshPairs = [['NOR', 'DTN'], ['NOR', 'EST'], ['WST', 'DTN'], ['WST', 'HTH'], ['DTN', 'EST'], ['DTN', 'HTH'], ['EST', 'BAY'], ['HTH', 'BAY']];
    for (const [aId, bId] of meshPairs) {
      const a = getStore(aId);
      const b = getStore(bId);
      if (!a.mapX || !b.mapX) continue;
      markup += `<line x1="${a.mapX}" y1="${a.mapY}" x2="${b.mapX}" y2="${b.mapY}" stroke="${border}" stroke-width="1" stroke-dasharray="3 5" opacity="0.55" />`;
    }

    // Draw active curved transfer lanes
    for (const lane of lanes.values()) {
      const a = getStore(lane.from);
      const b = getStore(lane.to);
      if (!a.mapX || !b.mapX) continue;
      const dx = b.mapX - a.mapX;
      const dy = b.mapY - a.mapY;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = Math.min(54, Math.max(26, dist * 0.16));
      const cx = (a.mapX + b.mapX) / 2 + nx * curveOffset;
      const cy = (a.mapY + b.mapY) / 2 + ny * curveOffset;

      // Trim endpoints slightly so arrows meet outer ring cleanly
      const startX = a.mapX + (cx - a.mapX) * 0.16;
      const startY = a.mapY + (cy - a.mapY) * 0.16;
      const endX = b.mapX + (cx - b.mapX) * 0.18;
      const endY = b.mapY + (cy - b.mapY) * 0.18;

      const isSelected = state.mapSelection.type === 'route' && state.mapSelection.id === lane.key;
      const isStoreSelected = state.mapSelection.type === 'store' && (lane.from === state.mapSelection.id || lane.to === state.mapSelection.id);
      const dim = state.mapSelection.type !== 'network' && !isSelected && !isStoreSelected;

      const stroke = lane.hasDelayed ? rust : lane.allDelivered ? emerald : accent;
      const marker = lane.hasDelayed ? 'url(#arrowRust)' : lane.allDelivered ? 'url(#arrowEmerald)' : 'url(#arrowAccent)';
      const width = isSelected ? 4 : Math.min(3.6, 1.8 + lane.items.length * 0.55);
      const midX = 0.25 * startX + 0.5 * cx + 0.25 * endX;
      const midY = 0.25 * startY + 0.5 * cy + 0.25 * endY;

      markup += `
        <g opacity="${dim ? 0.18 : 1}">
          <path d="M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}"
                fill="none" stroke="transparent" stroke-width="18" class="map-route-path" data-route-key="${esc(lane.key)}" />
          <path d="M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}"
                class="map-route-path ${lane.hasActive ? 'flow-animated' : ''}"
                stroke="${stroke}" stroke-width="${width}" opacity="${lane.allDelivered ? 0.58 : 0.9}"
                marker-end="${marker}" data-route-key="${esc(lane.key)}" />
          ${lane.items.length > 0 && !dim ? `
            <g transform="translate(${midX.toFixed(1)}, ${midY.toFixed(1)})" style="cursor:pointer" data-route-key="${esc(lane.key)}">
              <circle r="11" fill="${surface}" stroke="${stroke}" stroke-width="1.6" />
              <text text-anchor="middle" dy="3.5" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="${stroke}">${lane.items.length}</text>
            </g>` : ''}
        </g>`;
    }

    // Draw 6 Store Nodes
    for (const s of state.stores) {
      const onHand = storeCountOnHand(s.id);
      const inbound = storeCountInbound(s.id);
      const isSelected = state.mapSelection.type === 'store' && state.mapSelection.id === s.id;
      const pct = Math.min(1, onHand / Math.max(1, s.capacity / 6));
      const labelY = s.mapY > 300 ? s.mapY + 46 : s.mapY + 44;

      markup += `
        <g class="map-store-node ${isSelected ? 'selected' : ''}" data-store-id="${esc(s.id)}" transform="translate(${s.mapX}, ${s.mapY})">
          <circle class="node-halo" r="40" fill="${esc(s.color)}" opacity="${isSelected ? 0.16 : 0}" />
          <circle r="31" fill="${surface}" stroke="${isSelected ? accent : border}" stroke-width="${isSelected ? 2.5 : 1.5}" class="node-ring" filter="url(#nodeShadow)" />
          <circle r="24" fill="none" stroke="${esc(s.color)}" stroke-width="2.5" opacity="0.22" />
          <circle r="24" fill="none" stroke="${esc(s.color)}" stroke-width="2.5"
                  stroke-dasharray="${(pct * 150.8).toFixed(1)} 150.8" transform="rotate(-90)" stroke-linecap="round" />
          <text text-anchor="middle" dy="-2" font-family="var(--font-mono)" font-size="12" font-weight="700" fill="${ink}">${esc(s.code)}</text>
          <text text-anchor="middle" dy="12" font-family="var(--font-sans)" font-size="10.5" font-weight="600" fill="${muted}">${onHand} here</text>
          ${inbound > 0 ? `
            <g transform="translate(22, -22)">
              <circle r="10" fill="${accent}" stroke="${surface}" stroke-width="2" />
              <text text-anchor="middle" dy="3.5" font-family="var(--font-mono)" font-size="9.5" font-weight="700" fill="${isDark ? '#0d1520' : '#fff'}">+${inbound}</text>
            </g>` : ''}
        </g>
        <g transform="translate(${s.mapX}, ${labelY})" style="pointer-events:none;">
          <rect x="-56" y="-10" width="112" height="20" rx="6" fill="${surface}" opacity="0.92" stroke="${border}" stroke-width="0.8" />
          <text text-anchor="middle" dy="3.5" font-family="var(--font-sans)" font-size="11.5" font-weight="600" fill="${ink}">${esc(s.shortName)}</text>
        </g>`;
    }

    svg.innerHTML = markup;

    $$('[data-store-id]', svg).forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.storeId;
        state.mapSelection =
          state.mapSelection.type === 'store' && state.mapSelection.id === id
            ? { type: 'network', id: null }
            : { type: 'store', id };
        renderRouteMap();
        renderStoreDirectory();
      });
    });

    $$('[data-route-key]', svg).forEach((el) => {
      el.addEventListener('click', () => {
        state.mapSelection = { type: 'route', id: el.dataset.routeKey };
        renderRouteMap();
        renderStoreDirectory();
      });
    });

    renderMapInspector();
  }

  function renderMapInspector() {
    const panel = $('#mapInspector');
    if (!panel) return;
    const sel = state.mapSelection;

    if (sel.type === 'store') {
      const store = getStore(sel.id);
      const here = state.products.filter((p) => p.currentLocation === store.id);
      const inbound = state.products.filter((p) => p.targetLocation === store.id && p.currentLocation !== store.id && p.status !== 'delivered');
      const outbound = state.products.filter((p) => p.originalLocation === store.id && p.currentLocation !== store.id && p.status !== 'delivered');

      panel.innerHTML = `
        <div class="inspector-head">
          <div>
            <div style="display:flex;align-items:center;gap:7px;margin-bottom:3px;">
              <span class="store-badge-dot" style="background:${esc(store.color)}"></span>
              <span class="mono" style="font-size:11.5px;font-weight:700;color:var(--ink-muted)">${esc(store.code)}</span>
            </div>
            <h3 class="inspector-title">${esc(store.name)}</h3>
            <p class="inspector-sub">${esc(store.district)} · Mgr: ${esc(store.manager)}</p>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <button class="btn-ghost btn-sm" id="editSelectedStoreBtn" title="Edit ${esc(store.name)}">Edit</button>
            <button class="icon-btn-subtle" id="resetMapInspector" title="Back to network overview">✕</button>
          </div>
        </div>
        <div class="inspector-stats">
          <div class="inspector-stat-box"><strong>${here.length}</strong><span>On Hand</span></div>
          <div class="inspector-stat-box"><strong>${inbound.length}</strong><span>Inbound</span></div>
          <div class="inspector-stat-box"><strong>${outbound.length}</strong><span>Outbound</span></div>
        </div>
        <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--ink-muted)">Currently at ${esc(store.shortName)}</div>
        <div class="inspector-list">
          ${here.length ? here.map((p) => `
            <div class="inspector-item" data-open-id="${esc(p.id)}">
              <div class="inspector-item-title">${esc(p.name)}</div>
              <div class="inspector-item-meta">
                <span class="mono">${esc(getStore(p.originalLocation).code)} → ${esc(getStore(p.targetLocation).code)}</span>
                ${statusPillHTML(p.status)}
              </div>
            </div>`).join('') : '<p style="font-size:12.5px;color:var(--ink-faint)">No items currently checked into this store.</p>'}
        </div>
        <button class="btn-primary btn-full" id="dispatchFromStoreBtn">Log Transfer from ${esc(store.code)}</button>`;

      $('#editSelectedStoreBtn')?.addEventListener('click', () => openStoresModal(store.id));
      $('#resetMapInspector')?.addEventListener('click', () => {
        state.mapSelection = { type: 'network', id: null };
        renderRouteMap();
        renderStoreDirectory();
      });
      $('#dispatchFromStoreBtn')?.addEventListener('click', () => {
        openTransferModal({ originalLocation: store.id, currentLocation: store.id });
      });
    } else if (sel.type === 'route') {
      const [from, to] = sel.id.split('->');
      const items = state.products.filter((p) => p.originalLocation === from && p.targetLocation === to);
      panel.innerHTML = `
        <div class="inspector-head">
          <div>
            <span class="mono" style="font-size:11.5px;font-weight:700;color:var(--accent-text)">ACTIVE CORRIDOR</span>
            <h3 class="inspector-title">${esc(getStore(from).code)} → ${esc(getStore(to).code)}</h3>
            <p class="inspector-sub">${esc(getStore(from).shortName)} to ${esc(getStore(to).shortName)}</p>
          </div>
          <button class="icon-btn-subtle" id="resetMapInspector" title="Back to network overview">✕</button>
        </div>
        <div class="inspector-list">
          ${items.map((p) => `
            <div class="inspector-item" data-open-id="${esc(p.id)}">
              <div class="inspector-item-title">${esc(p.name)}</div>
              <div class="inspector-item-meta">
                <span>Now at <strong>${esc(getStore(p.currentLocation).shortName)}</strong></span>
                ${statusPillHTML(p.status)}
              </div>
              <div class="inspector-item-meta">
                <span>Qty: ${esc(p.quantity)}</span>
                <span>Due ${esc(formatShortDate(p.targetDate))}</span>
              </div>
            </div>`).join('')}
        </div>`;
      $('#resetMapInspector')?.addEventListener('click', () => {
        state.mapSelection = { type: 'network', id: null };
        renderRouteMap();
        renderStoreDirectory();
      });
    } else {
      const active = state.products.filter((p) => p.status !== 'delivered');
      panel.innerHTML = `
        <div class="inspector-head">
          <div>
            <h3 class="inspector-title">Network Overview</h3>
            <p class="inspector-sub">${active.length} active transfers across ${state.stores.length} stores</p>
          </div>
        </div>
        <div class="inspector-stats">
          <div class="inspector-stat-box"><strong>${state.stores.length}</strong><span>Stores</span></div>
          <div class="inspector-stat-box"><strong>${state.products.filter((p) => p.status === 'in_transit').length}</strong><span>Moving</span></div>
          <div class="inspector-stat-box"><strong>${state.products.filter((p) => p.status === 'delayed').length}</strong><span>Delayed</span></div>
        </div>
        <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--ink-muted)">Needs Attention &amp; Active</div>
        <div class="inspector-list">
          ${active.slice(0, 6).map((p) => `
            <div class="inspector-item" data-open-id="${esc(p.id)}">
              <div class="inspector-item-title">${esc(p.name)}</div>
              <div class="inspector-item-meta">
                <span class="mono">${esc(getStore(p.originalLocation).code)} · <strong>${esc(getStore(p.currentLocation).code)}</strong> → ${esc(getStore(p.targetLocation).code)}</span>
                ${statusPillHTML(p.status)}
              </div>
            </div>`).join('')}
        </div>`;
    }

    $$('[data-open-id]', panel).forEach((el) => {
      el.addEventListener('click', () => openDrawer(el.dataset.openId));
    });
  }

  function renderStoreDirectory() {
    const grid = $('#storeDirectoryGrid');
    if (!grid) return;
    grid.innerHTML = state.stores.map((s) => {
      const onHand = state.products.filter((p) => p.currentLocation === s.id).length;
      const inbound = state.products.filter((p) => p.targetLocation === s.id && p.currentLocation !== s.id && p.status !== 'delivered').length;
      const units = state.products.filter((p) => p.currentLocation === s.id).reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
      const pct = Math.min(100, Math.round((units / Math.max(1, s.capacity)) * 100));
      const isActive = state.mapSelection.type === 'store' && state.mapSelection.id === s.id;

      return `
        <div class="store-card ${isActive ? 'active' : ''}" data-dir-store="${esc(s.id)}">
          <div class="store-card-top">
            <span class="store-badge"><i class="store-badge-dot" style="background:${esc(s.color)}"></i>${esc(s.code)}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:11px;font-weight:600;color:var(--ink-muted)">${onHand} ${onHand === 1 ? 'item' : 'items'}</span>
              <button type="button" class="store-inline-edit-btn" data-edit-trigger="${esc(s.id)}" title="Edit ${esc(s.name)}" aria-label="Edit ${esc(s.name)}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
            </div>
          </div>
          <div>
            <h3>${esc(s.name)}</h3>
            <div class="store-card-district">${esc(s.district)}</div>
          </div>
          <div class="store-capacity-bar">
            <div class="store-capacity-fill" style="width:${pct}%;background:${esc(s.color)}"></div>
          </div>
          <div class="store-card-counts">
            <span>${units} qty</span>
            <span>${inbound} inbound</span>
          </div>
        </div>`;
    }).join('');

    $$('[data-dir-store]', grid).forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-edit-trigger]')) return;
        state.mapSelection = { type: 'store', id: card.dataset.dirStore };
        renderRouteMap();
        renderStoreDirectory();
      });
    });

    $$('[data-edit-trigger]', grid).forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openStoresModal(btn.dataset.editTrigger);
      });
    });
  }

  // ------------------------------------------------------------------
  // View 3: 6-Column Store Board (Drag-and-Drop + Quick Move)
  // ------------------------------------------------------------------
  function renderStoreBoard(products) {
    const grid = $('#boardGrid');
    if (!grid) return;

    grid.innerHTML = state.stores.map((s) => {
      const colItems = products.filter((p) => p.currentLocation === s.id);
      return `
        <div class="board-col" data-drop-store="${esc(s.id)}">
          <div class="board-col-head">
            <div class="board-col-title-row">
              <div class="board-col-title">
                <span class="store-badge-dot" style="background:${esc(s.color)}"></span>
                <span>${esc(s.shortName)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:4px;">
                <button type="button" class="store-inline-edit-btn" data-board-edit="${esc(s.id)}" title="Edit ${esc(s.name)}" aria-label="Edit ${esc(s.name)}">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <span class="board-count">${colItems.length}</span>
              </div>
            </div>
            <div class="board-col-sub">${esc(s.code)} · ${esc(s.manager)}</div>
          </div>
          <div class="board-col-body">
            ${colItems.length ? colItems.map((p) => {
              const flashCls = state.flashingIds.has(p.id) ? 'row-flash' : '';
              return `
                <article class="board-card ${flashCls}" draggable="true" data-product-id="${esc(p.id)}">
                  <div class="board-card-head">
                    <span class="board-card-title">${esc(p.name)}</span>
                  </div>
                  <div class="board-card-route">
                    <span>${esc(getStore(p.originalLocation).code)}</span>
                    <span>→</span>
                    <strong>${esc(getStore(p.targetLocation).code)}</strong>
                    <span style="margin-left:auto">Qty ${esc(p.quantity)}</span>
                  </div>
                  <div>${statusPillHTML(p.status)}</div>
                  <div class="board-card-foot">
                    <span>${p.targetDate ? `Due ${esc(formatShortDate(p.targetDate))}` : 'No due date'}</span>
                    <select class="board-move-select" aria-label="Move ${esc(p.name)} to store" data-move-id="${esc(p.id)}">
                      ${state.stores.map((opt) => `<option value="${esc(opt.id)}" ${opt.id === p.currentLocation ? 'selected' : ''}>${esc(opt.code)}</option>`).join('')}
                    </select>
                  </div>
                </article>`;
            }).join('') : `<div class="board-empty">Drop a product here to check into ${esc(s.shortName)}</div>`}
          </div>
        </div>`;
    }).join('');

    $$('[data-board-edit]', grid).forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openStoresModal(btn.dataset.boardEdit);
      });
    });

    // Drag & Drop handlers
    $$('.board-card', grid).forEach((card) => {
      const id = card.dataset.productId;
      card.addEventListener('click', (e) => {
        if (e.target.closest('select')) return;
        openDrawer(id);
      });
      card.addEventListener('dragstart', (e) => {
        state.draggedProductId = id;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
      });
      card.addEventListener('dragend', () => {
        state.draggedProductId = null;
        card.classList.remove('dragging');
        $$('.board-col', grid).forEach((c) => c.classList.remove('drag-over'));
      });
    });

    $$('.board-col', grid).forEach((col) => {
      const targetStore = col.dataset.dropStore;
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        col.classList.add('drag-over');
      });
      col.addEventListener('dragleave', (e) => {
        if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
      });
      col.addEventListener('drop', async (e) => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const id = state.draggedProductId || e.dataTransfer.getData('text/plain');
        if (id) await moveProductToStore(id, targetStore);
      });
    });

    // Accessible quick move dropdown for mobile/touch
    $$('.board-move-select', grid).forEach((sel) => {
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', async (e) => {
        e.stopPropagation();
        await moveProductToStore(sel.dataset.moveId, sel.value);
      });
    });
  }

  async function moveProductToStore(productId, storeId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product || product.currentLocation === storeId) return;
    try {
      await api(`/api/products/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          currentLocation: storeId,
          actor: state.user,
          clientId: state.clientId
        })
      });
      const arrived = storeId === product.targetLocation;
      showToast(
        arrived
          ? `${product.name} arrived at target ${getStore(storeId).shortName}!`
          : `Moved ${product.name} to ${getStore(storeId).shortName}`,
        arrived ? 'var(--emerald)' : 'var(--accent)'
      );
    } catch (err) {
      showToast(err.message, 'var(--rust)');
    }
  }

  // ------------------------------------------------------------------
  // Product Detail & Notes Drawer
  // ------------------------------------------------------------------
  function openDrawer(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    state.selectedProductId = productId;
    $('#drawerBackdrop').classList.remove('hidden');
    $('#detailDrawer').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderDrawerContent(product);
    pushPresence(productId);
  }

  function closeDrawer() {
    state.selectedProductId = null;
    $('#drawerBackdrop').classList.add('hidden');
    $('#detailDrawer').classList.add('hidden');
    document.body.style.overflow = '';
    pushPresence(null);
  }

  function renderLiveViewerBanner() {
    const banner = $('#liveViewerBanner');
    if (!banner || !state.selectedProductId) return;
    const others = state.presence.filter(
      (u) => u.clientId !== state.clientId && u.viewingProductId === state.selectedProductId
    );
    if (!others.length) {
      banner.classList.add('hidden');
      return;
    }
    banner.classList.remove('hidden');
    banner.innerHTML = `<span class="dot dot-transit"></span>${others.map((u) => esc(u.name)).join(', ')} ${others.length === 1 ? 'is' : 'are'} also viewing this transfer right now.`;
  }

  function renderDrawerContent(p, isRemoteUpdate = false) {
    const orig = getStore(p.originalLocation);
    const curr = getStore(p.currentLocation);
    const targ = getStore(p.targetLocation);
    const urg = getDateUrgency(p);
    const isAtTarget = p.currentLocation === p.targetLocation;

    const feedItems = [...p.notes]
      .filter((n) => state.feedFilter === 'all' || n.type === state.feedFilter)
      .reverse();

    const storeOptions = (selected) =>
      state.stores.map((s) => `<option value="${esc(s.id)}" ${s.id === selected ? 'selected' : ''}>${esc(s.code)} — ${esc(s.shortName)}</option>`).join('');

    $('#drawerContent').innerHTML = `
      <div class="drawer-head">
        <div style="min-width:0">
          <div class="drawer-eyebrow">
            ${p.sku ? `<span class="sku-tag">${esc(p.sku)}</span>` : ''}
            ${statusPillHTML(p.status)}
          </div>
          <h2 class="drawer-title" id="drawerTitle">${esc(p.name)}</h2>
          <div class="drawer-updated-line">
            <span>Updated ${esc(formatRelativeTime(p.updatedAt))} by <strong>${esc(p.updatedBy || 'Team')}</strong></span>
            ${isRemoteUpdate ? '<span style="color:var(--accent-text);font-weight:700;">● Synced live</span>' : ''}
          </div>
        </div>
        <button class="icon-btn" id="closeDrawerBtn" aria-label="Close detail panel">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <div class="live-viewer-banner hidden" id="liveViewerBanner"></div>

      <div class="drawer-body">
        <!-- Locations & Route Stepper -->
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>Store Journey</h3>
            ${!isAtTarget
              ? `<button class="btn-primary btn-sm" id="markArrivedBtn">Mark Arrived at ${esc(targ.code)}</button>`
              : `<span class="save-indicator">✓ At target store</span>`}
          </div>

          <div class="journey-visual">
            <div class="j-node">
              <div class="j-node-label">Original</div>
              <div class="j-node-code">${esc(orig.code)}</div>
              <div class="j-node-name">${esc(orig.shortName)}</div>
            </div>
            <div class="j-arrow">→</div>
            <div class="j-node ${isAtTarget ? 'is-done' : 'is-current'}">
              <div class="j-node-label">Current</div>
              <div class="j-node-code">${esc(curr.code)}</div>
              <div class="j-node-name">${esc(curr.shortName)}</div>
            </div>
            <div class="j-arrow">→</div>
            <div class="j-node ${isAtTarget ? 'is-done' : ''}">
              <div class="j-node-label">Target</div>
              <div class="j-node-code">${esc(targ.code)}</div>
              <div class="j-node-name">${esc(targ.shortName)}</div>
            </div>
          </div>

          <div class="drawer-grid-3">
            <div class="field">
              <label for="dOrigin">Original Store</label>
              <select id="dOrigin">${storeOptions(p.originalLocation)}</select>
            </div>
            <div class="field">
              <label for="dCurrent">Current Store</label>
              <select id="dCurrent">${storeOptions(p.currentLocation)}</select>
            </div>
            <div class="field">
              <label for="dTarget">Target Store</label>
              <select id="dTarget">${storeOptions(p.targetLocation)}</select>
            </div>
          </div>
        </section>

        <!-- Dates, Status & Quantity -->
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>Schedule &amp; Status</h3>
            <span class="date-urgency ${urg.cls}">${esc(urg.text)}</span>
          </div>
          <div class="drawer-grid-2">
            <div class="field">
              <label for="dShipDate">Ship / Origin Date</label>
              <input type="date" id="dShipDate" value="${esc(p.shipDate || '')}" />
            </div>
            <div class="field">
              <div class="due-label-row">
                <label for="dTargetDate">Due Date?</label>
                <div class="due-toggle" role="group" aria-label="Has due date">
                  <button type="button" class="due-toggle-btn ${p.targetDate ? 'active' : ''}" id="dDueYesBtn">Yes</button>
                  <button type="button" class="due-toggle-btn ${!p.targetDate ? 'active' : ''}" id="dDueNoBtn">No</button>
                </div>
              </div>
              <input type="date" id="dTargetDate" class="${p.targetDate ? '' : 'hidden'}" value="${esc(p.targetDate || '')}" />
              <div class="due-none-pill ${p.targetDate ? 'hidden' : ''}" id="dTargetDateNone">No due date</div>
            </div>
            <div class="field">
              <label for="dStatus">Transfer Status</label>
              <select id="dStatus">
                <option value="pending" ${p.status === 'pending' ? 'selected' : ''}>Pending</option>
                <option value="dispatched" ${p.status === 'dispatched' ? 'selected' : ''}>Dispatched</option>
                <option value="in_transit" ${p.status === 'in_transit' ? 'selected' : ''}>In Transit</option>
                <option value="delayed" ${p.status === 'delayed' ? 'selected' : ''}>Delayed / Hold</option>
                <option value="delivered" ${p.status === 'delivered' ? 'selected' : ''}>Delivered</option>
              </select>
            </div>
            <div class="field">
              <label for="dPriority">Priority</label>
              <select id="dPriority">
                <option value="low" ${p.priority === 'low' ? 'selected' : ''}>Low</option>
                <option value="normal" ${p.priority === 'normal' ? 'selected' : ''}>Normal</option>
                <option value="high" ${p.priority === 'high' ? 'selected' : ''}>High</option>
                <option value="urgent" ${p.priority === 'urgent' ? 'selected' : ''}>Urgent</option>
              </select>
            </div>
            <div class="field">
              <label for="dQty">Quantity</label>
              <input type="number" id="dQty" min="1" max="99999" value="${esc(p.quantity)}" />
            </div>
            <div class="field">
              <label for="dSku">Part Number / SKU</label>
              <div class="sku-input-row">
                <input type="text" id="dSku" value="${esc(p.sku || '')}" placeholder="Optional" maxlength="64" />
                <button type="button" class="btn-scan" id="scanSkuDrawerBtn" title="Scan barcode with camera" aria-label="Scan barcode with camera">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="8" x2="7" y2="16"/><line x1="11" y1="8" x2="11" y2="16"/><line x1="14" y1="8" x2="14" y2="16"/><line x1="17" y1="8" x2="17" y2="16"/></svg>
                  <span>Scan</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Dedicated Summary Note -->
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>Pinned Summary Note</h3>
            <span class="save-indicator" id="pinnedSaveStatus">Synced</span>
          </div>
          <textarea id="dPinnedNote" class="note-pinned-area" placeholder="Keep important handling instructions, customer hold details, or delivery notes pinned here...">${esc(p.pinnedNote || '')}</textarea>
        </section>

        <!-- Threaded Team Notes & Activity Log -->
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>Notes &amp; Activity (${p.notes.length})</h3>
            <div class="feed-tabs">
              <button class="feed-tab ${state.feedFilter === 'all' ? 'active' : ''}" data-feed-filter="all">All</button>
              <button class="feed-tab ${state.feedFilter === 'note' ? 'active' : ''}" data-feed-filter="note">Notes</button>
              <button class="feed-tab ${state.feedFilter === 'system' ? 'active' : ''}" data-feed-filter="system">History</button>
            </div>
          </div>

          <form id="noteComposerForm" class="note-composer">
            <textarea id="newNoteInput" placeholder="Leave a timestamped note for your team across all 6 stores… (Ctrl+Enter to post)"></textarea>
            <div class="note-composer-foot">
              <div class="tag-pills">
                ${NOTE_TAGS.map((tag) => `<button type="button" class="tag-chip ${state.selectedNoteTag === tag ? 'active' : ''}" data-note-tag="${esc(tag)}">${esc(tag)}</button>`).join('')}
              </div>
              <button type="submit" class="btn-primary btn-sm">Post Note</button>
            </div>
          </form>

          <div class="activity-feed">
            ${feedItems.length ? feedItems.map((n) => {
              const isSys = n.type === 'system';
              const tagSlug = String(n.tag || '').toLowerCase().split(' ')[0];
              return `
                <div class="feed-item">
                  <div class="feed-avatar ${isSys ? 'is-system' : ''}" style="background:${esc(n.authorColor || '#5B6270')}">
                    ${isSys ? '•' : esc(initials(n.author))}
                  </div>
                  <div class="feed-bubble ${isSys ? 'is-system' : ''}">
                    <div class="feed-meta">
                      <span class="feed-author">
                        ${esc(n.author)}
                        ${n.store ? `<span class="mono" style="font-size:10.5px;font-weight:500;color:var(--ink-faint)">${esc(n.store)}</span>` : ''}
                        ${n.tag ? `<span class="feed-tag tag-${esc(tagSlug)}">${esc(n.tag)}</span>` : ''}
                      </span>
                      <span class="feed-time" title="${esc(formatDateTime(n.createdAt))}">
                        ${esc(formatRelativeTime(n.createdAt))}
                        ${!isSys ? `<button class="icon-btn-subtle" style="width:20px;height:20px;vertical-align:middle;margin-left:2px;" data-del-note="${esc(n.id)}" title="Delete note">×</button>` : ''}
                      </span>
                    </div>
                    <div class="feed-text">${esc(n.text)}</div>
                  </div>
                </div>`;
            }).join('') : `<p style="font-size:12.5px;color:var(--ink-faint);text-align:center;padding:12px;">No entries in this filter yet.</p>`}
          </div>
        </section>
      </div>

      <div class="drawer-foot">
        <button class="btn-danger btn-sm" id="deleteProductBtn">Delete Transfer</button>
        <button class="btn-secondary btn-sm" id="doneDrawerBtn">Done</button>
      </div>
    `;

    renderLiveViewerBanner();

    const patchField = async (patch) => {
      try {
        await api(`/api/products/${p.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...patch, actor: state.user, clientId: state.clientId })
        });
      } catch (err) {
        showToast(err.message, 'var(--rust)');
      }
    };

    $('#closeDrawerBtn').addEventListener('click', closeDrawer);
    $('#doneDrawerBtn').addEventListener('click', closeDrawer);

    $('#markArrivedBtn')?.addEventListener('click', () => {
      patchField({ currentLocation: p.targetLocation, status: 'delivered' });
      showToast(`Marked arrived at ${targ.name}`, 'var(--emerald)');
    });

    $('#dOrigin').addEventListener('change', (e) => patchField({ originalLocation: e.target.value }));
    $('#dCurrent').addEventListener('change', (e) => patchField({ currentLocation: e.target.value }));
    $('#dTarget').addEventListener('change', (e) => patchField({ targetLocation: e.target.value }));
    $('#dShipDate').addEventListener('change', (e) => patchField({ shipDate: e.target.value }));
    $('#dTargetDate').addEventListener('change', (e) => patchField({ targetDate: e.target.value }));
    $('#dDueYesBtn')?.addEventListener('click', () => {
      const next = $('#dTargetDate').value || localTodayISO(2);
      $('#dDueYesBtn').classList.add('active');
      $('#dDueNoBtn').classList.remove('active');
      $('#dTargetDate').classList.remove('hidden');
      $('#dTargetDateNone').classList.add('hidden');
      $('#dTargetDate').value = next;
      patchField({ targetDate: next });
    });
    $('#dDueNoBtn')?.addEventListener('click', () => {
      $('#dDueNoBtn').classList.add('active');
      $('#dDueYesBtn').classList.remove('active');
      $('#dTargetDate').classList.add('hidden');
      $('#dTargetDateNone').classList.remove('hidden');
      $('#dTargetDate').value = '';
      patchField({ targetDate: '' });
    });
    $('#dStatus').addEventListener('change', (e) => patchField({ status: e.target.value }));
    $('#dPriority').addEventListener('change', (e) => patchField({ priority: e.target.value }));
    $('#dQty').addEventListener('change', (e) => patchField({ quantity: Number(e.target.value) || 1 }));
    $('#dSku').addEventListener('change', (e) => patchField({ sku: e.target.value.trim().toUpperCase() }));
    $('#scanSkuDrawerBtn')?.addEventListener('click', () => {
      openBarcodeScanner($('#dSku'), (code) => {
        const clean = String(code || '').trim().toUpperCase();
        $('#dSku').value = clean;
        patchField({ sku: clean });
      });
    });

    // Pinned summary note auto-save on debounce + blur
    let pinTimer = null;
    const pinEl = $('#dPinnedNote');
    const pinStatus = $('#pinnedSaveStatus');
    pinEl.addEventListener('input', () => {
      pinStatus.textContent = 'Saving…';
      pinStatus.style.color = 'var(--amber)';
      clearTimeout(pinTimer);
      pinTimer = setTimeout(async () => {
        await patchField({ pinnedNote: pinEl.value });
        pinStatus.textContent = 'Saved & synced';
        pinStatus.style.color = 'var(--emerald)';
      }, 650);
    });
    pinEl.addEventListener('blur', async () => {
      clearTimeout(pinTimer);
      if (pinEl.value !== (p.pinnedNote || '')) {
        await patchField({ pinnedNote: pinEl.value });
        pinStatus.textContent = 'Saved & synced';
        pinStatus.style.color = 'var(--emerald)';
      }
    });

    // Feed tabs
    $$('[data-feed-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.feedFilter = btn.dataset.feedFilter;
        renderDrawerContent(p);
      });
    });

    // Note tag chips
    $$('[data-note-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedNoteTag = btn.dataset.noteTag;
        $$('[data-note-tag]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    // Composer submit
    const noteInput = $('#newNoteInput');
    const submitNote = async () => {
      const text = noteInput.value.trim();
      if (!text) return;
      noteInput.disabled = true;
      try {
        await api(`/api/products/${p.id}/notes`, {
          method: 'POST',
          body: JSON.stringify({
            text,
            tag: state.selectedNoteTag,
            store: state.user.store,
            actor: state.user,
            clientId: state.clientId
          })
        });
        showToast('Note posted & synced', 'var(--emerald)');
      } catch (err) {
        noteInput.disabled = false;
        showToast(err.message, 'var(--rust)');
      }
    };

    $('#noteComposerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      submitNote();
    });
    noteInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        submitNote();
      }
    });

    // Delete note
    $$('[data-del-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/products/${p.id}/notes/${btn.dataset.delNote}?clientId=${encodeURIComponent(state.clientId)}`, {
            method: 'DELETE'
          });
        } catch (err) {
          showToast(err.message, 'var(--rust)');
        }
      });
    });

    // Delete transfer
    $('#deleteProductBtn').addEventListener('click', async () => {
      if (!confirm(`Delete "${p.name}" from the tracker for all users?`)) return;
      try {
        await api(`/api/products/${p.id}?clientId=${encodeURIComponent(state.clientId)}&actor=${encodeURIComponent(state.user.name)}`, {
          method: 'DELETE'
        });
        closeDrawer();
        showToast(`Deleted ${p.name}`, 'var(--rust)');
      } catch (err) {
        showToast(err.message, 'var(--rust)');
      }
    });
  }

  // ------------------------------------------------------------------
  // Create Transfer Modal
  // ------------------------------------------------------------------
  function setModalDueMode(hasDue) {
    const yesBtn = $('#fDueYesBtn');
    const noBtn = $('#fDueNoBtn');
    const input = $('#fTargetDate');
    const noneEl = $('#fTargetDateNone');
    if (yesBtn) yesBtn.classList.toggle('active', hasDue);
    if (noBtn) noBtn.classList.toggle('active', !hasDue);
    if (input) {
      input.classList.toggle('hidden', !hasDue);
      if (hasDue && !input.value) input.value = localTodayISO(2);
      if (!hasDue) input.value = '';
    }
    if (noneEl) noneEl.classList.toggle('hidden', hasDue);
  }

  function openTransferModal(defaults = {}) {
    const form = $('#transferForm');
    form.reset();
    const today = localTodayISO(0);
    const dueStr = localTodayISO(2);

    $('#fOrigin').value = defaults.originalLocation || state.user.store || state.stores[0]?.id || 'DTN';
    $('#fCurrent').value = defaults.currentLocation || $('#fOrigin').value;
    const altTarget = state.stores.find((s) => s.id !== $('#fOrigin').value)?.id || 'WST';
    $('#fTarget').value = defaults.targetLocation || altTarget;
    $('#fShipDate').value = today;
    $('#fTargetDate').value = dueStr;
    setModalDueMode(true);
    updateModalRoutePreview();

    $('#transferModalBackdrop').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#fName').focus(), 40);
  }

  function closeTransferModal() {
    $('#transferModalBackdrop').classList.add('hidden');
    if (!state.selectedProductId) document.body.style.overflow = '';
  }

  function updateModalRoutePreview() {
    const o = $('#fOrigin')?.value;
    const c = $('#fCurrent')?.value;
    const t = $('#fTarget')?.value;
    if (o && c && t) {
      $('#modalRoutePreview').textContent = `${getStore(o).code} → ${getStore(c).code} → ${getStore(t).code}`;
    }
  }

  // ------------------------------------------------------------------
  // Manage 6 Stores Modal
  // ------------------------------------------------------------------
  const STORE_COLORS = ['#1B4D7A', '#2F6F5E', '#8C5A2B', '#9A3D4B', '#3D5A80', '#5B6270', '#0F766E', '#B45309'];
  let dirtyStoreCards = new Set();

  function refreshStoresDirtyFooter() {
    const summary = $('#storesDirtySummary');
    const saveAllBtn = $('#saveAllStoresBtn');
    const count = dirtyStoreCards.size;
    if (summary) {
      if (count > 0) {
        summary.textContent = `${count} ${count === 1 ? 'store has' : 'stores have'} unsaved changes`;
        summary.classList.add('is-dirty');
      } else {
        summary.textContent = 'All changes saved & synced';
        summary.classList.remove('is-dirty');
      }
    }
    if (saveAllBtn) {
      saveAllBtn.disabled = count === 0;
      saveAllBtn.textContent = count > 1 ? `Save All (${count})` : 'Save All Changes';
    }
  }

  function readStoreCardPayload(card) {
    const codeRaw = card.querySelector('[data-field="code"]').value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6);
    const nameRaw = card.querySelector('[data-field="name"]').value.trim();
    const shortRaw = card.querySelector('[data-field="shortName"]').value.trim();
    const districtRaw = card.querySelector('[data-field="district"]').value.trim();
    const managerRaw = card.querySelector('[data-field="manager"]').value.trim();
    const capVal = Number(card.querySelector('[data-field="capacity"]').value);
    const color = card.dataset.color || '#1B4D7A';
    return {
      code: codeRaw || card.dataset.origCode || card.dataset.editStore,
      name: nameRaw || card.dataset.origName || 'Store',
      shortName: shortRaw || (nameRaw ? nameRaw.split(' ')[0].slice(0, 20) : 'Store'),
      district: districtRaw,
      manager: managerRaw,
      capacity: Number.isFinite(capVal) ? Math.max(5, Math.min(500, Math.round(capVal))) : 40,
      color
    };
  }

  async function saveStoreCard(card, { silent = false } = {}) {
    const storeId = card.dataset.editStore;
    const statusEl = card.querySelector('.store-save-state');
    const saveBtn = card.querySelector('[data-save-store]');
    const payload = readStoreCardPayload(card);

    if (statusEl) {
      statusEl.textContent = 'Saving…';
      statusEl.className = 'store-save-state is-saving';
    }
    if (saveBtn) saveBtn.disabled = true;

    try {
      await api(`/api/stores/${storeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...payload, clientId: state.clientId })
      });
      card.dataset.origCode = payload.code;
      card.dataset.origName = payload.name;
      card.querySelector('[data-field="code"]').value = payload.code;
      card.querySelector('[data-field="shortName"]').value = payload.shortName;
      card.querySelector('.store-card-code-preview').textContent = payload.code;
      card.querySelector('.store-badge-dot').style.background = payload.color;
      card.classList.remove('is-dirty');
      dirtyStoreCards.delete(storeId);
      if (statusEl) {
        statusEl.textContent = '✓ Saved';
        statusEl.className = 'store-save-state is-saved';
      }
      refreshStoresDirtyFooter();
      if (!silent) showToast(`Saved ${payload.name}`, payload.color);
      return true;
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = 'Save failed';
        statusEl.className = 'store-save-state is-error';
      }
      if (saveBtn) saveBtn.disabled = false;
      showToast(err.message, 'var(--rust)');
      return false;
    }
  }

  function openStoresModal(focusStoreId = null) {
    dirtyStoreCards.clear();
    const list = $('#storesEditorList');
    if (!state.stores.length) {
      const cfg = window.__relayGetConfigStatus ? window.__relayGetConfigStatus() : {};
      const errText = cfg.lastError || '';
      list.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:34px 20px;">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:6px;">No store locations loaded yet</h3>
          <p style="font-size:13px;color:var(--ink-muted);max-width:460px;margin:0 auto 14px;">
            ${errText
              ? `Could not load stores from Supabase: <strong>${esc(errText)}</strong>`
              : 'Waiting on your database connection, or the <code>stores</code> table in Supabase is still empty.'}
          </p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn-primary" id="retryLoadStoresBtn">Retry Connection</button>
            <button type="button" class="btn-secondary" id="openCloudSyncFromModalBtn">Cloud Sync Settings</button>
          </div>
        </div>`;
      const summary = $('#storesDirtySummary');
      const saveAllBtn = $('#saveAllStoresBtn');
      if (summary) { summary.textContent = errText ? 'Connection error' : 'Waiting for stores…'; summary.classList.add('is-dirty'); }
      if (saveAllBtn) saveAllBtn.disabled = true;
      $('#retryLoadStoresBtn')?.addEventListener('click', () => {
        showToast('Reconnecting to Supabase…', 'var(--accent)');
        connectSSE();
        setTimeout(() => openStoresModal(focusStoreId), 1200);
      });
      $('#openCloudSyncFromModalBtn')?.addEventListener('click', () => {
        closeStoresModal();
        const pop = $('#presencePopover');
        pop?.classList.remove('hidden');
        if (typeof refreshCloudUI === 'function') refreshCloudUI();
      });
      $('#storesModalBackdrop').classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      return;
    }
    list.innerHTML = state.stores.map((s) => `
      <div class="store-editor-card" data-edit-store="${esc(s.id)}" data-color="${esc(s.color)}" data-orig-code="${esc(s.code)}" data-orig-name="${esc(s.name)}">
        <div class="store-editor-head">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span class="store-badge"><i class="store-badge-dot" style="background:${esc(s.color)}"></i><span class="store-card-code-preview">${esc(s.code)}</span></span>
            <span class="store-save-state is-saved">Saved</span>
          </div>
          <button type="button" class="btn-secondary btn-sm store-card-save-btn" data-save-store="${esc(s.id)}" disabled>Save</button>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label>Store Name</label>
            <input type="text" data-field="name" value="${esc(s.name)}" maxlength="48" placeholder="Downtown Flagship" />
          </div>
          <div class="field">
            <label>Short Label <span class="label-hint">(tabs &amp; map)</span></label>
            <input type="text" data-field="shortName" value="${esc(s.shortName)}" maxlength="20" placeholder="Downtown" />
          </div>
        </div>

        <div class="form-grid-3-compact">
          <div class="field">
            <label>Code</label>
            <input type="text" class="mono store-code-input" data-field="code" value="${esc(s.code)}" maxlength="6" placeholder="DTN" />
          </div>
          <div class="field">
            <label>District / Address</label>
            <input type="text" data-field="district" value="${esc(s.district)}" maxlength="60" placeholder="Market St · SF" />
          </div>
          <div class="field">
            <label>Capacity</label>
            <input type="number" data-field="capacity" value="${esc(s.capacity)}" min="5" max="500" />
          </div>
        </div>

        <div class="form-grid-2 store-editor-bottom-row">
          <div class="field">
            <label>Manager</label>
            <input type="text" data-field="manager" value="${esc(s.manager)}" maxlength="48" placeholder="Store manager" />
          </div>
          <div class="field">
            <label>Color Accent</label>
            <div class="store-color-swatches">
              ${STORE_COLORS.map((c) => `
                <button type="button" class="swatch-btn swatch-btn-sm ${c.toLowerCase() === String(s.color || '').toLowerCase() ? 'selected' : ''}"
                        data-store-color="${esc(c)}" style="background:${esc(c)}" aria-label="Color ${esc(c)}"></button>`).join('')}
            </div>
          </div>
        </div>
      </div>`).join('');

    $$('.store-editor-card', list).forEach((card) => {
      const storeId = card.dataset.editStore;
      const statusEl = card.querySelector('.store-save-state');
      const saveBtn = card.querySelector('[data-save-store]');

      const markDirty = () => {
        dirtyStoreCards.add(storeId);
        card.classList.add('is-dirty');
        if (statusEl) {
          statusEl.textContent = 'Unsaved';
          statusEl.className = 'store-save-state is-dirty';
        }
        if (saveBtn) saveBtn.disabled = false;
        refreshStoresDirtyFooter();
      };

      $$('input', card).forEach((input) => {
        input.addEventListener('input', () => {
          if (input.dataset.field === 'code') {
            const up = input.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
            if (input.value !== up) input.value = up;
            card.querySelector('.store-card-code-preview').textContent = up || card.dataset.origCode;
          }
          markDirty();
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (dirtyStoreCards.has(storeId)) saveStoreCard(card);
          }
        });
      });

      $$('[data-store-color]', card).forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextColor = btn.dataset.storeColor;
          card.dataset.color = nextColor;
          card.querySelector('.store-badge-dot').style.background = nextColor;
          $$('[data-store-color]', card).forEach((b) => b.classList.toggle('selected', b === btn));
          markDirty();
        });
      });

      saveBtn.addEventListener('click', () => saveStoreCard(card));
    });

    const saveAllBtn = $('#saveAllStoresBtn');
    if (saveAllBtn) {
      saveAllBtn.onclick = async () => {
        const targets = $$('.store-editor-card', list).filter((c) => dirtyStoreCards.has(c.dataset.editStore));
        if (!targets.length) return;
        saveAllBtn.disabled = true;
        saveAllBtn.textContent = 'Saving…';
        const results = await Promise.all(targets.map((c) => saveStoreCard(c, { silent: true })));
        const okCount = results.filter(Boolean).length;
        if (okCount > 0) {
          showToast(`Saved ${okCount} ${okCount === 1 ? 'store' : 'stores'} & synced live`, 'var(--emerald)');
        }
        if (dirtyStoreCards.size === 0) closeStoresModal();
        else refreshStoresDirtyFooter();
      };
    }

    refreshStoresDirtyFooter();
    $('#storesModalBackdrop').classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    if (typeof focusStoreId === 'string' && focusStoreId) {
      const targetCard = list.querySelector(`[data-edit-store="${CSS.escape(focusStoreId)}"]`);
      if (targetCard) {
        setTimeout(() => {
          targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetCard.classList.add('is-highlighted');
          targetCard.querySelector('[data-field="name"]')?.focus();
          setTimeout(() => targetCard.classList.remove('is-highlighted'), 2200);
        }, 60);
      }
    }
  }

  function closeStoresModal() {
    $('#storesModalBackdrop').classList.add('hidden');
    if (!state.selectedProductId && $('#transferModalBackdrop').classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
  }

  // ------------------------------------------------------------------
  // Presence & Profile Popover
  // ------------------------------------------------------------------
  function initProfileForm() {
    $('#pName').value = state.user.name;
    $('#pRole').value = state.user.role;
    $('#pStore').value = state.user.store;
    const swatches = $('#profileColorSwatches');
    swatches.innerHTML = AVATAR_COLORS.map((c) => `
      <button type="button" class="swatch-btn ${c.toLowerCase() === state.user.color.toLowerCase() ? 'selected' : ''}"
              data-swatch="${esc(c)}" style="background:${esc(c)}" aria-label="Color ${esc(c)}"></button>`).join('');
    $$('[data-swatch]', swatches).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.user.color = btn.dataset.swatch;
        $$('[data-swatch]', swatches).forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });
  }

  // ------------------------------------------------------------------
  // View Switching
  // ------------------------------------------------------------------
  function setView(viewName) {
    state.activeView = viewName;
    $$('.view-tab, .mobile-view-tab').forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle('active', active);
      if (btn.hasAttribute('aria-selected')) btn.setAttribute('aria-selected', String(active));
    });
    $('#viewTransfers').classList.toggle('active', viewName === 'transfers');
    $('#viewMap').classList.toggle('active', viewName === 'map');
    $('#viewBoard').classList.toggle('active', viewName === 'board');

    if (viewName === 'map') {
      renderRouteMap();
      renderStoreDirectory();
    }
  }

  // ------------------------------------------------------------------
  // Camera Barcode Scanner (Native BarcodeDetector + ZXing Safari fallback)
  // ------------------------------------------------------------------
  let activeScanStream = null;
  let activeScanRAF = null;
  let activeZxingControls = null;
  let activeScanCallback = null;

  function loadZxingFallback() {
    if (window.ZXingBrowser) return Promise.resolve(window.ZXingBrowser);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/umd/zxing-browser.min.js';
      s.onload = () => resolve(window.ZXingBrowser);
      s.onerror = () => reject(new Error('Could not load barcode reader library.'));
      document.head.appendChild(s);
    });
  }

  function closeBarcodeScanner() {
    if (activeScanRAF) {
      cancelAnimationFrame(activeScanRAF);
      activeScanRAF = null;
    }
    if (activeZxingControls) {
      try { activeZxingControls.stop(); } catch {}
      activeZxingControls = null;
    }
    if (activeScanStream) {
      activeScanStream.getTracks().forEach((t) => t.stop());
      activeScanStream = null;
    }
    const video = $('#scannerVideo');
    if (video) video.srcObject = null;
    activeScanCallback = null;
    $('#scannerModalBackdrop')?.classList.add('hidden');
  }

  async function openBarcodeScanner(targetInput, onDetected) {
    const backdrop = $('#scannerModalBackdrop');
    const video = $('#scannerVideo');
    const statusEl = $('#scannerStatus');
    if (!backdrop || !video || !statusEl) return;

    closeBarcodeScanner();
    activeScanCallback = onDetected || ((code) => {
      if (targetInput) {
        targetInput.value = String(code || '').trim().toUpperCase();
        targetInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    statusEl.className = 'scanner-status';
    statusEl.textContent = 'Requesting camera access…';
    backdrop.classList.remove('hidden');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusEl.className = 'scanner-status is-error';
      statusEl.textContent = 'Camera scanning requires a modern mobile browser over HTTPS.';
      return;
    }

    const handleSuccess = (raw) => {
      const code = String(raw || '').trim();
      if (!code) return;
      const cb = activeScanCallback;
      statusEl.className = 'scanner-status is-success';
      statusEl.textContent = `Scanned: ${code}`;
      if (navigator.vibrate) { try { navigator.vibrate(60); } catch {} }
      if (cb) cb(code);
      showToast(`Scanned ${code}`, 'var(--emerald)');
      setTimeout(closeBarcodeScanner, 380);
    };

    // Try native BarcodeDetector first (Android Chrome, Edge, newer Safari)
    if ('BarcodeDetector' in window) {
      try {
        const formats = ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'qr_code'];
        const detector = new window.BarcodeDetector({ formats });
        activeScanStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        video.srcObject = activeScanStream;
        await video.play();
        statusEl.textContent = 'Align barcode inside the box…';

        const scanLoop = async () => {
          if (!activeScanStream) return;
          try {
            const results = await detector.detect(video);
            if (results && results.length && results[0].rawValue) {
              handleSuccess(results[0].rawValue);
              return;
            }
          } catch {}
          activeScanRAF = requestAnimationFrame(scanLoop);
        };
        activeScanRAF = requestAnimationFrame(scanLoop);
        return;
      } catch (err) {
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          statusEl.className = 'scanner-status is-error';
          statusEl.textContent = 'Camera permission denied. Allow camera access in browser settings and try again.';
          return;
        }
        // Fall through to ZXing fallback
        if (activeScanStream) {
          activeScanStream.getTracks().forEach((t) => t.stop());
          activeScanStream = null;
        }
      }
    }

    // Fallback: ZXingBrowser (works great on iPhone Safari!)
    try {
      statusEl.textContent = 'Loading barcode scanner…';
      const zxing = await loadZxingFallback();
      const reader = new zxing.BrowserMultiFormatReader();
      statusEl.textContent = 'Align barcode inside the box…';
      activeZxingControls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        video,
        (result, err) => {
          if (result && result.getText) {
            handleSuccess(result.getText());
          }
        }
      );
    } catch (err) {
      statusEl.className = 'scanner-status is-error';
      if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        statusEl.textContent = 'Camera permission denied. Allow camera access in browser settings and try again.';
      } else {
        statusEl.textContent = `Could not start scanner: ${err?.message || 'Camera unavailable.'}`;
      }
    }
  }


  // ------------------------------------------------------------------
  // Event Wiring
  // ------------------------------------------------------------------
  function bindEvents() {
    // View tabs
    $$('.view-tab, .mobile-view-tab').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    $('#brandHome').addEventListener('click', (e) => {
      e.preventDefault();
      setView('transfers');
    });

    // Theme
    $('#themeToggle').addEventListener('click', toggleTheme);

    // Metric Strip quick filters
    $$('.metric-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        const next = cell.dataset.statusFilter;
        state.filters.status = state.filters.status === next && next !== 'all' ? 'all' : next;
        $('#filterStatus').value = state.filters.status;
        renderAll();
      });
    });

    // Search & Filters
    $('#searchInput').addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      renderAll();
    });
    $('#filterOrigin').addEventListener('change', (e) => { state.filters.origin = e.target.value; renderAll(); });
    $('#filterCurrent').addEventListener('change', (e) => { state.filters.current = e.target.value; renderAll(); });
    $('#filterTarget').addEventListener('change', (e) => { state.filters.target = e.target.value; renderAll(); });
    $('#filterStatus').addEventListener('change', (e) => { state.filters.status = e.target.value; renderAll(); });
    $('#sortBy').addEventListener('change', (e) => { state.filters.sort = e.target.value; renderAll(); });

    const resetFilters = () => {
      state.filters = { search: '', origin: 'all', current: 'all', target: 'all', status: 'all', sort: 'updated_desc' };
      $('#searchInput').value = '';
      $('#filterOrigin').value = 'all';
      $('#filterCurrent').value = 'all';
      $('#filterTarget').value = 'all';
      $('#filterStatus').value = 'all';
      $('#sortBy').value = 'updated_desc';
      renderAll();
    };
    $('#clearFiltersBtn').addEventListener('click', resetFilters);
    $('#emptyResetBtn').addEventListener('click', resetFilters);

    // Mobile filter toggle
    $('#mobileFilterToggle').addEventListener('click', () => {
      const grp = $('#filterGroup');
      const open = grp.classList.toggle('open');
      $('#mobileFilterToggle').setAttribute('aria-expanded', String(open));
    });

    // Export CSV
    $('#exportCsvBtn').addEventListener('click', () => {
      window.__relayExportCsv && window.__relayExportCsv();
      showToast('Exported transfers to CSV', 'var(--accent)');
    });

    // New Transfer modal triggers
    $('#newTransferBtn').addEventListener('click', () => openTransferModal());
    $('#mobileFab').addEventListener('click', () => openTransferModal());
    $('#emptyNewBtn').addEventListener('click', () => openTransferModal());
    $('#closeTransferModal').addEventListener('click', closeTransferModal);
    $('#cancelTransferModal').addEventListener('click', closeTransferModal);
    $('#transferModalBackdrop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeTransferModal();
    });

    ['fOrigin', 'fCurrent', 'fTarget'].forEach((id) => {
      $(`#${id}`).addEventListener('change', updateModalRoutePreview);
    });

    $('#fDueYesBtn')?.addEventListener('click', () => setModalDueMode(true));
    $('#fDueNoBtn')?.addEventListener('click', () => setModalDueMode(false));
    $('#scanSkuModalBtn')?.addEventListener('click', () => openBarcodeScanner($('#fSku')));
    $('#closeScannerModal')?.addEventListener('click', closeBarcodeScanner);
    $('#cancelScannerBtn')?.addEventListener('click', closeBarcodeScanner);
    $('#scannerModalBackdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeBarcodeScanner();
    });

    $('#transferForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#submitTransferBtn');
      btn.disabled = true;
      try {
        const payload = {
          name: $('#fName').value.trim(),
          sku: $('#fSku').value.trim().toUpperCase(),
          quantity: Number($('#fQty').value) || 1,
          originalLocation: $('#fOrigin').value,
          currentLocation: $('#fCurrent').value,
          targetLocation: $('#fTarget').value,
          shipDate: $('#fShipDate').value,
          targetDate: $('#fTargetDate').value,
          status: $('#fStatus').value,
          priority: $('#fPriority').value,
          pinnedNote: $('#fNote').value.trim(),
          actor: state.user,
          clientId: state.clientId
        };
        const res = await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        closeTransferModal();
        showToast(`Saved ${res.product.name}`, 'var(--emerald)');
      } catch (err) {
        showToast(err.message, 'var(--rust)');
      } finally {
        btn.disabled = false;
      }
    });

    // Drawer backdrop
    $('#drawerBackdrop').addEventListener('click', closeDrawer);

    // Stores config modal
    $('#storesConfigBtn').addEventListener('click', () => openStoresModal());
    $('#closeStoresModal').addEventListener('click', closeStoresModal);
    $('#doneStoresModal').addEventListener('click', closeStoresModal);
    $('#storesModalBackdrop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeStoresModal();
    });

    // Presence popover
    const popover = $('#presencePopover');
    $('#presenceTrigger').addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = popover.classList.contains('hidden');
      popover.classList.toggle('hidden');
      if (willOpen) {
        initProfileForm();
        renderPresence();
      }
    });
    document.addEventListener('click', (e) => {
      if (!popover.classList.contains('hidden') && !popover.contains(e.target) && !$('#presenceTrigger').contains(e.target)) {
        popover.classList.add('hidden');
      }
    });

    $('#profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.user.name = $('#pName').value.trim() || 'Team Member';
      state.user.role = $('#pRole').value.trim() || 'Store Lead';
      state.user.store = $('#pStore').value || 'DTN';
      saveUserLocal(state.user);
      await pushPresence(state.selectedProductId);
      renderPresence();
      popover.classList.add('hidden');
      showToast(`Signed in as ${state.user.name}`, state.user.color);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if ($('#scannerModalBackdrop') && !$('#scannerModalBackdrop').classList.contains('hidden')) closeBarcodeScanner();
        else if (!$('#transferModalBackdrop').classList.contains('hidden')) closeTransferModal();
        else if (!$('#storesModalBackdrop').classList.contains('hidden')) closeStoresModal();
        else if (!popover.classList.contains('hidden')) popover.classList.add('hidden');
        else if (state.selectedProductId) closeDrawer();
        return;
      }
      if (inField) return;
      if (e.key === '/') {
        e.preventDefault();
        $('#searchInput').focus();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openTransferModal();
      } else if (e.key === '1') setView('transfers');
      else if (e.key === '2') setView('map');
      else if (e.key === '3') setView('board');
    });

    // Responsive table/card toggle on resize
    window.addEventListener('resize', () => {
      const scroll = $('.table-scroll');
      if (!scroll) return;
      if (!$('#emptyState').classList.contains('hidden')) return;
      scroll.style.display = window.innerWidth > 900 ? 'block' : 'none';
    });
  }

  // ------------------------------------------------------------------
  // Bootstrap
  // ------------------------------------------------------------------
  // Cloud Sync (Supabase) popover status & controls
  function refreshCloudUI() {
    const st = window.__relayGetConfigStatus ? window.__relayGetConfigStatus() : { mode: 'local' };
    const badge = document.getElementById('cloudModeBadge');
    const hint = document.getElementById('cloudModeHint');
    const urlIn = document.getElementById('sbUrlInput');
    const clearBtn = document.getElementById('sbClearBtn');
    const resetBtn = document.getElementById('resetDemoBtn');
    if (!badge) return;
    if (st.mode === 'supabase') {
      badge.textContent = 'Supabase Live';
      badge.style.color = 'var(--emerald)';
      badge.style.background = 'var(--emerald-soft)';
      if (hint) hint.textContent = 'Connected to Supabase Realtime Postgres across all devices.';
      if (urlIn && st.url) urlIn.value = st.url;
      if (clearBtn) clearBtn.style.display = st.hasOverride ? 'inline-flex' : 'none';
      if (resetBtn) resetBtn.style.display = 'none';
      const syncLbl = document.getElementById('syncLabel');
      if (syncLbl && state.connected) syncLbl.textContent = 'Live';
    } else {
      badge.textContent = 'Local Demo';
      badge.style.color = 'var(--amber)';
      badge.style.background = 'var(--amber-soft)';
      if (resetBtn) resetBtn.style.display = 'inline-flex';
      if (clearBtn) clearBtn.style.display = 'none';
      const syncLbl = document.getElementById('syncLabel');
      if (syncLbl && state.connected) syncLbl.textContent = 'Demo';
    }
  }
  document.getElementById('sbConnectBtn')?.addEventListener('click', () => {
    const url = document.getElementById('sbUrlInput')?.value.trim();
    const key = document.getElementById('sbKeyInput')?.value.trim();
    if (!url || !key) {
      showToast('Enter both Supabase Project URL and anon key', 'var(--amber)');
      return;
    }
    window.__relaySaveSupabaseConfig && window.__relaySaveSupabaseConfig(url, key);
  });
  document.getElementById('sbClearBtn')?.addEventListener('click', () => {
    window.__relayClearSupabaseConfig && window.__relayClearSupabaseConfig();
  });
  document.getElementById('resetDemoBtn')?.addEventListener('click', () => {
    if (confirm('Reset demo transfers and notes back to defaults?')) {
      window.__relayResetDemo && window.__relayResetDemo();
      showToast('Demo data reset', 'var(--accent)');
    }
  });
  document.getElementById('bannerRetryBtn')?.addEventListener('click', () => {
    showToast('Reconnecting to Supabase…', 'var(--accent)');
    connectSSE();
  });
  document.getElementById('bannerCloudBtn')?.addEventListener('click', () => {
    const pop = document.getElementById('presencePopover');
    pop?.classList.remove('hidden');
    refreshCloudUI();
  });
  const _origPresenceClick = document.getElementById('presenceTrigger');
  _origPresenceClick?.addEventListener('click', refreshCloudUI);
  const _cd = document.getElementById('currentDateLabel');
  if (_cd) _cd.textContent = TODAY_REF.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  initTheme();
  bindEvents();
  refreshCloudUI();
  connectSSE();
})();
