/* =====================================================================
   Relay — Supabase Realtime + Presence Adapter (with Local Fallback)
   Powers GitHub Pages deployment with true multi-user real-time sync.
   Falls back seamlessly to localStorage + BroadcastChannel when empty.
   ===================================================================== */

(() => {
  'use strict';

  const LS_DB_KEY = 'relay_ghpages_db_v1';
  const LS_CFG_KEY = 'relay_supabase_override_v1';
  const CHANNEL_NAME = 'relay_ghpages_sync_v1';

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

  function normalizeSupabaseUrl(raw) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return '';
    try {
      const parsed = new URL(cleaned);
      // Strip accidentally pasted paths like /rest/v1/ or /auth/v1
      if (parsed.hostname.endsWith('.supabase.co') || parsed.pathname.includes('/rest/')) {
        return parsed.origin;
      }
      return cleaned.replace(/\/+$/, '');
    } catch {
      return cleaned.replace(/\/rest\/v1\/?.*$/i, '').replace(/\/+$/, '');
    }
  }

  function getEffectiveConfig() {
    const fileCfg = window.RELAY_CONFIG || {};
    let override = {};
    try {
      override = JSON.parse(localStorage.getItem(LS_CFG_KEY) || '{}') || {};
    } catch {}
    const url = normalizeSupabaseUrl(override.url || fileCfg.SUPABASE_URL || '');
    const key = String(override.key || fileCfg.SUPABASE_ANON_KEY || '').trim();
    return {
      url,
      key,
      hasOverride: Boolean(override.url && override.key),
      configured: Boolean(url && key && window.supabase && typeof window.supabase.createClient === 'function')
    };
  }

  window.__relayLastError = null;

  window.__relayGetConfigStatus = () => {
    const c = getEffectiveConfig();
    return {
      mode: c.configured ? 'supabase' : 'local',
      url: c.url,
      hasKey: Boolean(c.key),
      hasOverride: c.hasOverride,
      lastError: window.__relayLastError || null,
      sdkLoaded: Boolean(window.supabase && typeof window.supabase.createClient === 'function')
    };
  };

  window.__relaySaveSupabaseConfig = (url, key) => {
    try {
      localStorage.setItem(LS_CFG_KEY, JSON.stringify({
        url: normalizeSupabaseUrl(url),
        key: String(key || '').trim()
      }));
    } catch {}
    window.location.reload();
  };

  window.__relayClearSupabaseConfig = () => {
    try { localStorage.removeItem(LS_CFG_KEY); } catch {}
    window.location.reload();
  };

  // Seed data for Local Demo Mode (before Supabase is connected)
  const SEED_STORES = [
    { id: 'DTN', code: 'DTN', name: 'Downtown Flagship', shortName: 'Downtown',   district: 'Market St · SF',             manager: 'Elena Morales', color: '#1B4D7A', capacity: 60,  mapX: 495, mapY: 195 },
    { id: 'NOR', code: 'NOR', name: 'Northside Gallery', shortName: 'Northside',  district: 'Chestnut St · Marina',       manager: 'Marcus Chen',   color: '#2F6F5E', capacity: 40,  mapX: 255, mapY: 98  },
    { id: 'WST', code: 'WST', name: 'Westlake Plaza',    shortName: 'Westlake',   district: 'Ocean Ave · West',           manager: 'Priya Nair',    color: '#8C5A2B', capacity: 45,  mapX: 160, mapY: 280 },
    { id: 'EST', code: 'EST', name: 'Eastport Commons',  shortName: 'Eastport',   district: 'Embarcadero · Pier 14',      manager: 'Devon Brooks',  color: '#5B6270', capacity: 50,  mapX: 735, mapY: 120 },
    { id: 'HTH', code: 'HTH', name: 'Hawthorne Studio',  shortName: 'Hawthorne',  district: 'Division St · Design Dist.', manager: 'Hannah Sato',   color: '#9A3D4B', capacity: 38,  mapX: 540, mapY: 365 },
    { id: 'BAY', code: 'BAY', name: 'Harbor Warehouse',  shortName: 'Harbor Hub', district: 'Pier 24 · Central Depot',    manager: 'Tomas Alvarez', color: '#3D5A80', capacity: 120, mapX: 810, mapY: 315 }
  ];

  function hoursAgo(h) {
    return new Date(Date.now() - h * 3600000).toISOString();
  }

  function buildSeedDB() {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      stores: clone(SEED_STORES),
      products: [
        {
          id: 'prd_1001', sku: 'FRN-4028', name: 'Alder Lounge Chair (Oat Linen)', category: 'Furniture',
          quantity: 4, unit: 'units', originalLocation: 'BAY', currentLocation: 'DTN', targetLocation: 'WST',
          status: 'in_transit', priority: 'high', shipDate: '2026-12-22', targetDate: '2026-12-26',
          pinnedNote: 'VIP showroom floor refresh at Westlake. Wrap brass legs separately before loading onto the afternoon van.',
          createdAt: hoursAgo(74), updatedAt: hoursAgo(1.2), updatedBy: 'Elena Morales',
          notes: [
            { id: 'nt_1', type: 'system', author: 'Tomas Alvarez', authorColor: '#3D5A80', store: 'BAY', text: 'Created transfer from Harbor Warehouse to Westlake Plaza (4 units).', tag: 'Created', createdAt: hoursAgo(74) },
            { id: 'nt_2', type: 'note', author: 'Elena Morales', authorColor: '#1B4D7A', store: 'DTN', text: 'Staged at Bay 2 awaiting cross-town courier. Expected at Westlake before 11 AM tomorrow.', tag: 'Transfer Ready', createdAt: hoursAgo(1.2) }
          ]
        },
        {
          id: 'prd_1002', sku: 'LGT-1184', name: 'Brushed Brass Linear Pendant 48"', category: 'Lighting',
          quantity: 6, unit: 'boxes', originalLocation: 'EST', currentLocation: 'EST', targetLocation: 'NOR',
          status: 'delayed', priority: 'urgent', shipDate: '2026-12-20', targetDate: '2026-12-23',
          pinnedNote: 'Hold lifted after canopy bracket replacement arrived. Needs expedited courier to Northside Gallery.',
          createdAt: hoursAgo(125), updatedAt: hoursAgo(0.4), updatedBy: 'Devon Brooks',
          notes: [
            { id: 'nt_3', type: 'note', author: 'Devon Brooks', authorColor: '#5B6270', store: 'EST', text: 'Paused dispatch — one box was missing mounting canopy hardware. Replacement pulled from display stock.', tag: 'Delay', createdAt: hoursAgo(26) },
            { id: 'nt_4', type: 'note', author: 'Marcus Chen', authorColor: '#2F6F5E', store: 'NOR', text: 'Installer is confirmed for Dec 27 morning. Please message when courier scans out.', tag: 'Customer Hold', createdAt: hoursAgo(0.4) }
          ]
        },
        {
          id: 'prd_1003', sku: 'CER-8820', name: 'Kinto Stoneware Espresso Set (6pc)', category: 'Homeware',
          quantity: 18, unit: 'sets', originalLocation: 'BAY', currentLocation: 'HTH', targetLocation: 'HTH',
          status: 'delivered', priority: 'normal', shipDate: '2026-12-19', targetDate: '2026-12-23',
          pinnedNote: 'Received intact and checked into backroom shelf C4. Ready for weekend table display.',
          createdAt: hoursAgo(148), updatedAt: hoursAgo(19), updatedBy: 'Hannah Sato',
          notes: [
            { id: 'nt_5', type: 'system', author: 'Hannah Sato', authorColor: '#9A3D4B', store: 'HTH', text: 'Arrived at target location Hawthorne Studio. Status changed to Delivered.', tag: 'Delivered', createdAt: hoursAgo(19) }
          ]
        },
        {
          id: 'prd_1004', sku: 'TEX-3310', name: 'Merino Bouclé Throw — Warm Fog', category: 'Textiles',
          quantity: 24, unit: 'units', originalLocation: 'NOR', currentLocation: 'DTN', targetLocation: 'EST',
          status: 'in_transit', priority: 'normal', shipDate: '2026-12-24', targetDate: '2026-12-27',
          pinnedNote: 'Rebalancing post-holiday stock from Northside to Eastport waterfront display.',
          createdAt: hoursAgo(30), updatedAt: hoursAgo(2.8), updatedBy: 'Marcus Chen',
          notes: [
            { id: 'nt_6', type: 'note', author: 'Elena Morales', authorColor: '#1B4D7A', store: 'DTN', text: 'Cross-docked at Downtown with the evening shuttle manifest #88.', tag: 'Condition', createdAt: hoursAgo(2.8) }
          ]
        },
        {
          id: 'prd_1005', sku: 'AUD-5502', name: 'Acoustic Felt Wall Panels (Charcoal)', category: 'Architectural',
          quantity: 12, unit: 'packs', originalLocation: 'WST', currentLocation: 'BAY', targetLocation: 'DTN',
          status: 'dispatched', priority: 'normal', shipDate: '2026-12-25', targetDate: '2026-12-28',
          pinnedNote: 'Leftover unopened packs from Westlake listening room remodel returning via Harbor.',
          createdAt: hoursAgo(16), updatedAt: hoursAgo(4.5), updatedBy: 'Priya Nair',
          notes: [
            { id: 'nt_7', type: 'note', author: 'Tomas Alvarez', authorColor: '#3D5A80', store: 'BAY', text: 'Checked into Harbor rack B2. Scheduled on Monday morning flatbed route.', tag: 'Transfer Ready', createdAt: hoursAgo(4.5) }
          ]
        },
        {
          id: 'prd_1006', sku: 'FRN-7120', name: 'White Oak Dining Bench 72"', category: 'Furniture',
          quantity: 2, unit: 'units', originalLocation: 'DTN', currentLocation: 'HTH', targetLocation: 'NOR',
          status: 'in_transit', priority: 'high', shipDate: '2026-12-23', targetDate: '2026-12-26',
          pinnedNote: 'Keep flat on padded blankets — oiled oak top is sensitive to moisture.',
          createdAt: hoursAgo(54), updatedAt: hoursAgo(3.1), updatedBy: 'Hannah Sato',
          notes: []
        },
        {
          id: 'prd_1007', sku: 'APP-2091', name: 'Canvas Weekender Tote (Moss)', category: 'Accessories',
          quantity: 15, unit: 'units', originalLocation: 'BAY', currentLocation: 'BAY', targetLocation: 'EST',
          status: 'pending', priority: 'normal', shipDate: '2026-12-26', targetDate: '2026-12-29',
          pinnedNote: 'Picking queued for Dec 26 morning shift. Include brass luggage tags inside pocket.',
          createdAt: hoursAgo(9), updatedAt: hoursAgo(6), updatedBy: 'Tomas Alvarez',
          notes: []
        },
        {
          id: 'prd_1008', sku: 'FRN-4095', name: 'Travertine Plinth Side Table', category: 'Furniture',
          quantity: 3, unit: 'units', originalLocation: 'HTH', currentLocation: 'WST', targetLocation: 'WST',
          status: 'delivered', priority: 'high', shipDate: '2026-12-18', targetDate: '2026-12-22',
          pinnedNote: 'Two units placed in front window vignette; third held wrapped in stockroom.',
          createdAt: hoursAgo(170), updatedAt: hoursAgo(42), updatedBy: 'Priya Nair',
          notes: []
        },
        {
          id: 'prd_1009', sku: 'OPT-6140', name: 'Arched Floor Mirror — Smoked Oak', category: 'Decor',
          quantity: 2, unit: 'crates', originalLocation: 'NOR', currentLocation: 'NOR', targetLocation: 'BAY',
          status: 'dispatched', priority: 'high', shipDate: '2026-12-25', targetDate: '2026-12-27',
          pinnedNote: 'Glass crates MUST remain upright. Lift-gate van booked for 3:00 PM pickup.',
          createdAt: hoursAgo(12), updatedAt: hoursAgo(0.9), updatedBy: 'Marcus Chen',
          notes: []
        },
        {
          id: 'prd_1010', sku: 'KIT-9421', name: 'Cast Iron Dutch Oven 5.5qt (Slate)', category: 'Homeware',
          quantity: 9, unit: 'boxes', originalLocation: 'EST', currentLocation: 'DTN', targetLocation: 'DTN',
          status: 'delivered', priority: 'normal', shipDate: '2026-12-21', targetDate: '2026-12-24',
          pinnedNote: 'Emergency replenishment after weekend cooking demo sold out all floor stock.',
          createdAt: hoursAgo(98), updatedAt: hoursAgo(10), updatedBy: 'Elena Morales',
          notes: []
        },
        {
          id: 'prd_1011', sku: 'LGT-1290', name: 'Opal Glass Table Lamp (Matte Black)', category: 'Lighting',
          quantity: 8, unit: 'boxes', originalLocation: 'WST', currentLocation: 'EST', targetLocation: 'HTH',
          status: 'delayed', priority: 'high', shipDate: '2026-12-21', targetDate: '2026-12-24',
          pinnedNote: 'Misrouted to Eastport on Dec 23 van. Flagged for morning transfer down to Hawthorne.',
          createdAt: hoursAgo(102), updatedAt: hoursAgo(1.8), updatedBy: 'Devon Brooks',
          notes: []
        },
        {
          id: 'prd_1012', sku: 'FRN-5018', name: 'Sculpted Walnut Stool (Pair)', category: 'Furniture',
          quantity: 5, unit: 'pairs', originalLocation: 'HTH', currentLocation: 'BAY', targetLocation: 'NOR',
          status: 'in_transit', priority: 'normal', shipDate: '2026-12-23', targetDate: '2026-12-27',
          pinnedNote: 'Check felt glide pads upon receipt at Northside.',
          createdAt: hoursAgo(48), updatedAt: hoursAgo(7.2), updatedBy: 'Tomas Alvarez',
          notes: []
        }
      ]
    };
  }

  function statusLabel(st) {
    return ({
      in_transit: 'On the way',
      dispatched: 'On the way',
      delivered: 'Arrived',
      pending: 'Other',
      delayed: 'Other'
    })[st] || st;
  }

  function mockResponse(status, data) {
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(clone(data))
    });
  }

  // CSV export helper (shared by both Supabase and Local modes)
  let latestCache = { stores: [], products: [] };
  window.__relayExportCsv = () => {
    const storeName = (id) => (latestCache.stores.find((s) => s.id === id) || {}).name || id;
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = ['Part Number / SKU', 'Product Name', 'Quantity', 'Original Location', 'Current Location', 'Target Location', 'Status', 'Priority', 'Ship Date', 'Target Date', 'Last Updated', 'Updated By', 'Summary Note', 'Note Count'];
    const rows = latestCache.products.map((p) => [
      p.sku || '', p.name, p.quantity,
      storeName(p.originalLocation), storeName(p.currentLocation), storeName(p.targetLocation),
      statusLabel(p.status), p.priority, p.shipDate, p.targetDate, p.updatedAt, p.updatedBy,
      p.pinnedNote, (p.notes || []).filter((n) => n.type === 'note').length
    ]);
    const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'relay-store-transfers.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // =====================================================================
  // MODE A: SUPABASE REALTIME + POSTGRES
  // =====================================================================
  const cfg = getEffectiveConfig();
  if (cfg.configured) {
    window.__relayMode = 'supabase';
    const sb = window.supabase.createClient(cfg.url, cfg.key, {
      realtime: { params: { eventsPerSecond: 10 } }
    });

    const activeES = [];
    let version = 1;
    let presenceChannel = null;
    let currentPresenceUser = null;
    let lastLocalActionTs = new Map(); // id -> timestamp to avoid double-toasting own writes

    const mapStore = (r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      shortName: r.short_name,
      district: r.district || '',
      manager: r.manager || '',
      color: r.color || '#1B4D7A',
      capacity: Number(r.capacity) || 40,
      mapX: Number(r.map_x) || 480,
      mapY: Number(r.map_y) || 220,
      sortOrder: Number(r.sort_order) || 0
    });

    const mapNote = (r) => ({
      id: r.id,
      productId: r.product_id,
      type: r.type || 'note',
      author: r.author || 'Team Member',
      authorColor: r.author_color || '#1B4D7A',
      store: r.store || '',
      text: r.text || '',
      tag: r.tag || 'Note',
      createdAt: r.created_at
    });

    const mapProduct = (r, notesByProduct) => ({
      id: r.id,
      sku: r.sku,
      name: r.name,
      category: r.category || 'General',
      quantity: Number(r.quantity) || 1,
      unit: r.unit || 'units',
      originalLocation: r.original_location,
      currentLocation: r.current_location,
      targetLocation: r.target_location,
      status: r.status || 'in_transit',
      priority: r.priority || 'normal',
      shipDate: r.ship_date || '',
      targetDate: r.target_date || '',
      pinnedNote: r.pinned_note || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by || 'Team Member',
      notes: (notesByProduct.get(r.id) || []).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    });

    const emit = (name, payload) => {
      activeES.forEach((es) => es._dispatch(name, payload));
    };

    const getStoreName = (id) => (latestCache.stores.find((s) => s.id === id) || {}).name || id;
    const isValidStore = (id) => latestCache.stores.some((s) => s.id === id);

    async function fetchSnapshot() {
      const [sRes, pRes, nRes] = await Promise.all([
        sb.from('stores').select('*').order('sort_order', { ascending: true }),
        sb.from('products').select('*').order('updated_at', { ascending: false }),
        sb.from('notes').select('*').order('created_at', { ascending: true })
      ]);
      if (sRes.error) throw sRes.error;
      if (pRes.error) throw pRes.error;
      if (nRes.error) throw nRes.error;

      const notesByProduct = new Map();
      (nRes.data || []).forEach((row) => {
        const n = mapNote(row);
        if (!notesByProduct.has(n.productId)) notesByProduct.set(n.productId, []);
        notesByProduct.get(n.productId).push(n);
      });

      latestCache.stores = (sRes.data || []).map(mapStore);
      latestCache.products = (pRes.data || []).map((row) => mapProduct(row, notesByProduct));
      return latestCache;
    }

    async function fetchOneProduct(productId) {
      const [pRes, nRes] = await Promise.all([
        sb.from('products').select('*').eq('id', productId).maybeSingle(),
        sb.from('notes').select('*').eq('product_id', productId).order('created_at', { ascending: true })
      ]);
      if (pRes.error) throw pRes.error;
      if (!pRes.data) return null;
      const notesMap = new Map([[productId, (nRes.data || []).map(mapNote)]]);
      const prod = mapProduct(pRes.data, notesMap);
      const idx = latestCache.products.findIndex((x) => x.id === productId);
      if (idx !== -1) latestCache.products[idx] = prod;
      else latestCache.products.unshift(prod);
      return prod;
    }

    function markLocal(id) {
      lastLocalActionTs.set(id, Date.now());
    }
    function wasJustLocal(id) {
      const ts = lastLocalActionTs.get(id);
      return Boolean(ts && Date.now() - ts < 2500);
    }

    function formatPresenceState(stateObj) {
      const list = [];
      Object.values(stateObj || {}).forEach((arr) => {
        if (Array.isArray(arr) && arr.length) list.push(arr[0]);
      });
      return list;
    }

    class SupabaseEventSource {
      constructor(url) {
        this.url = url;
        this.listeners = {};
        this.readyState = 1;
        activeES.push(this);
        const u = new URL(url, 'http://local.invalid');
        const clientId = u.searchParams.get('clientId') || uid('cli');
        this.clientId = clientId;
        currentPresenceUser = {
          clientId,
          userId: u.searchParams.get('userId') || clientId,
          name: u.searchParams.get('name') || 'Team Member',
          role: u.searchParams.get('role') || 'Store Lead',
          store: u.searchParams.get('store') || 'DTN',
          color: u.searchParams.get('color') || '#1B4D7A',
          viewingProductId: null,
          lastSeen: new Date().toISOString()
        };
        this.boot(clientId);
      }

      async boot(clientId) {
        try {
          await fetchSnapshot();
          window.__relayLastError = null;
          this._dispatch('open', {});
          this._dispatch('init', {
            clientId,
            version,
            stores: latestCache.stores,
            products: latestCache.products,
            presence: [currentPresenceUser]
          });
          this.subscribeRealtime();
        } catch (err) {
          console.error('Supabase init failed:', err);
          window.__relayLastError = err?.message || String(err);
          if (this.onerror) this.onerror(err);
        }
      }

      subscribeRealtime() {
        if (presenceChannel) {
          try { sb.removeChannel(presenceChannel); } catch {}
        }
        presenceChannel = sb.channel('relay_live_room', {
          config: { presence: { key: currentPresenceUser.clientId } }
        });

        presenceChannel
          .on('presence', { event: 'sync' }, () => {
            const users = formatPresenceState(presenceChannel.presenceState());
            emit('presence', { users, count: users.length });
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stores' }, async () => {
            const { data } = await sb.from('stores').select('*').order('sort_order', { ascending: true });
            if (data) {
              latestCache.stores = data.map(mapStore);
              version += 1;
              emit('stores_updated', { version, stores: latestCache.stores, clientId: null, summary: 'Store directory updated' });
            }
          })
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'products' }, async (payload) => {
            const id = payload.new?.id;
            if (!id || wasJustLocal(id)) return;
            const prod = await fetchOneProduct(id);
            if (!prod) return;
            version += 1;
            emit('product_created', {
              version,
              product: prod,
              actor: prod.updatedBy,
              clientId: null,
              summary: `${prod.updatedBy} logged ${prod.name} (${prod.originalLocation} → ${prod.targetLocation})`
            });
          })
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'products' }, async (payload) => {
            const id = payload.new?.id;
            if (!id || wasJustLocal(id)) return;
            const prod = await fetchOneProduct(id);
            if (!prod) return;
            version += 1;
            emit('product_updated', {
              version,
              product: prod,
              actor: prod.updatedBy,
              clientId: null,
              summary: `${prod.updatedBy} updated ${prod.name}`
            });
          })
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'products' }, (payload) => {
            const id = payload.old?.id;
            if (!id || wasJustLocal(id)) return;
            const existing = latestCache.products.find((p) => p.id === id);
            latestCache.products = latestCache.products.filter((p) => p.id !== id);
            version += 1;
            emit('product_deleted', {
              version,
              id,
              name: existing?.name || 'Transfer',
              clientId: null,
              summary: `Removed ${existing?.name || 'a transfer'}`
            });
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, async (payload) => {
            const noteId = payload.new?.id || payload.old?.id;
            const productId = payload.new?.product_id || payload.old?.product_id;
            if (!productId || (noteId && wasJustLocal(noteId)) || wasJustLocal(productId)) return;
            const prod = await fetchOneProduct(productId);
            if (!prod) return;
            version += 1;
            const isInsert = payload.eventType === 'INSERT';
            emit('product_updated', {
              version,
              product: prod,
              actor: payload.new?.author || prod.updatedBy,
              actorColor: payload.new?.author_color,
              clientId: null,
              summary: isInsert && payload.new?.type === 'note'
                ? `${payload.new.author} added a note on ${prod.name}`
                : ''
            });
          })
          .subscribe(async (status) => {
            if (status === 'SUBSCRIBED') {
              this._dispatch('open', {});
              try { await presenceChannel.track(currentPresenceUser); } catch {}
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              if (this.onerror) this.onerror(new Error(status));
            }
          });
      }

      addEventListener(name, fn) {
        (this.listeners[name] = this.listeners[name] || []).push(fn);
      }
      _dispatch(name, payload) {
        const ev = { data: JSON.stringify(clone(payload)) };
        (this.listeners[name] || []).forEach((fn) => fn(ev));
      }
      close() {
        const i = activeES.indexOf(this);
        if (i !== -1) activeES.splice(i, 1);
        if (presenceChannel) {
          try { sb.removeChannel(presenceChannel); } catch {}
          presenceChannel = null;
        }
      }
    }
    window.EventSource = SupabaseEventSource;

    window.__relayResetDemo = null; // Disable destructive reset when live on Supabase

    const origFetch = window.fetch ? window.fetch.bind(window) : null;
    window.fetch = async (input, init = {}) => {
      const urlStr = typeof input === 'string' ? input : input.url;
      if (!urlStr.startsWith('/api/')) {
        return origFetch ? origFetch(input, init) : Promise.reject(new Error('Offline'));
      }
      const u = new URL(urlStr, 'http://local.invalid');
      const path = u.pathname;
      const method = (init.method || 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : {};
      const now = new Date().toISOString();

      try {
        if (method === 'GET' && path === '/api/state') {
          await fetchSnapshot();
          return mockResponse(200, { version, stores: latestCache.stores, products: latestCache.products, presence: [] });
        }

        if (method === 'POST' && path === '/api/presence') {
          if (currentPresenceUser) {
            if (body.name) currentPresenceUser.name = body.name;
            if (body.role) currentPresenceUser.role = body.role;
            if (body.store && isValidStore(body.store)) currentPresenceUser.store = body.store;
            if (body.color) currentPresenceUser.color = body.color;
            if ('viewingProductId' in body) currentPresenceUser.viewingProductId = body.viewingProductId || null;
            currentPresenceUser.lastSeen = now;
            if (presenceChannel) {
              try { await presenceChannel.track(currentPresenceUser); } catch {}
            }
          }
          return mockResponse(200, { ok: true });
        }

        if (method === 'POST' && path === '/api/products') {
          const name = String(body.name || '').trim();
          if (!name) return mockResponse(400, { error: 'Product name is required.' });
          const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
          const id = uid('prd');
          const orig = isValidStore(body.originalLocation) ? body.originalLocation : latestCache.stores[0].id;
          const targ = isValidStore(body.targetLocation) ? body.targetLocation : latestCache.stores[1].id;
          const curr = isValidStore(body.currentLocation) ? body.currentLocation : orig;
          const qty = Math.max(1, Math.round(Number(body.quantity) || 1));
          const unit = String(body.unit || '').trim();
          const pinnedNote = String(body.pinnedNote || '').trim();

          markLocal(id);
          const { error: pErr } = await sb.from('products').insert({
            id,
            sku: String(body.sku || '').trim().toUpperCase(),
            name,
            category: String(body.category || '').trim(),
            quantity: qty,
            unit,
            original_location: orig,
            current_location: curr,
            target_location: targ,
            status: body.status || 'in_transit',
            priority: body.priority || 'normal',
            ship_date: body.shipDate || null,
            target_date: body.targetDate || null,
            pinned_note: pinnedNote,
            created_at: now,
            updated_at: now,
            updated_by: actor.name
          });
          if (pErr) return mockResponse(500, { error: pErr.message });

          const noteRows = [{
            id: uid('nt'),
            product_id: id,
            type: 'system',
            author: actor.name,
            author_color: actor.color,
            store: orig,
            text: `Created transfer from ${getStoreName(orig)} to ${getStoreName(targ)} (qty ${qty}).`,
            tag: 'Created',
            created_at: now
          }];
          if (pinnedNote) {
            noteRows.push({
              id: uid('nt'),
              product_id: id,
              type: 'note',
              author: actor.name,
              author_color: actor.color,
              store: actor.store,
              text: pinnedNote,
              tag: 'Note',
              created_at: now
            });
          }
          noteRows.forEach((r) => markLocal(r.id));
          await sb.from('notes').insert(noteRows);

          const product = await fetchOneProduct(id);
          version += 1;
          emit('product_created', { version, product, actor: actor.name, actorColor: actor.color, clientId: body.clientId });
          return mockResponse(201, { version, product });
        }

        const m = path.match(/^\/api\/products\/([^/]+)(\/.*)?$/);
        if (m) {
          const productId = m[1];
          const sub = m[2] || '';
          const existing = latestCache.products.find((x) => x.id === productId);
          if (!existing) return mockResponse(404, { error: 'Product not found.' });

          if (method === 'POST' && sub === '/notes') {
            const text = String(body.text || '').trim();
            if (!text) return mockResponse(400, { error: 'Note text is required.' });
            const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
            const nid = uid('nt');
            markLocal(nid);
            markLocal(productId);
            const { error } = await sb.from('notes').insert({
              id: nid,
              product_id: productId,
              type: 'note',
              author: actor.name,
              author_color: actor.color,
              store: body.store || actor.store,
              text,
              tag: body.tag || 'Note',
              created_at: now
            });
            if (error) return mockResponse(500, { error: error.message });
            await sb.from('products').update({ updated_at: now, updated_by: actor.name }).eq('id', productId);
            const product = await fetchOneProduct(productId);
            version += 1;
            emit('product_updated', { version, product, actor: actor.name, actorColor: actor.color, clientId: body.clientId });
            return mockResponse(201, { version, product });
          }

          const nm = sub.match(/^\/notes\/([^/]+)$/);
          if (method === 'DELETE' && nm) {
            markLocal(nm[1]);
            markLocal(productId);
            await sb.from('notes').delete().eq('id', nm[1]);
            await sb.from('products').update({ updated_at: now }).eq('id', productId);
            const product = await fetchOneProduct(productId);
            version += 1;
            emit('product_updated', { version, product, clientId: u.searchParams.get('clientId') });
            return mockResponse(200, { version, product });
          }

          if (method === 'PATCH' && sub === '') {
            const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
            const updates = { updated_at: now, updated_by: actor.name };
            const logs = [];

            if (body.quantity !== undefined) updates.quantity = Math.max(1, Math.round(Number(body.quantity) || 1));
            if (typeof body.sku === 'string') updates.sku = body.sku.trim().toUpperCase().slice(0, 64);
            if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 140);
            if (typeof body.unit === 'string') updates.unit = body.unit.trim();
            if (body.priority) updates.priority = body.priority;
            if (body.originalLocation && isValidStore(body.originalLocation) && body.originalLocation !== existing.originalLocation) {
              updates.original_location = body.originalLocation;
              logs.push({ text: `Original location updated: ${getStoreName(existing.originalLocation)} → ${getStoreName(body.originalLocation)}.`, tag: 'Location' });
            }
            if (body.targetLocation && isValidStore(body.targetLocation) && body.targetLocation !== existing.targetLocation) {
              updates.target_location = body.targetLocation;
              logs.push({ text: `Target location updated: ${getStoreName(existing.targetLocation)} → ${getStoreName(body.targetLocation)}.`, tag: 'Location' });
            }
            if (body.currentLocation && isValidStore(body.currentLocation) && body.currentLocation !== existing.currentLocation) {
              updates.current_location = body.currentLocation;
              const targ = updates.target_location || existing.targetLocation;
              const arrived = body.currentLocation === targ;
              logs.push({
                text: arrived
                  ? `Arrived at target location ${getStoreName(body.currentLocation)} (from ${getStoreName(existing.currentLocation)}).`
                  : `Moved current location: ${getStoreName(existing.currentLocation)} → ${getStoreName(body.currentLocation)}.`,
                tag: arrived ? 'Delivered' : 'Location'
              });
              if (arrived && !body.status) updates.status = 'delivered';
              else if (!arrived && existing.status === 'delivered' && !body.status) updates.status = 'in_transit';
            }
            if (body.status && body.status !== existing.status) {
              updates.status = body.status;
              logs.push({
                text: `Status changed: ${statusLabel(existing.status)} → ${statusLabel(body.status)}.`,
                tag: body.status === 'delivered' ? 'Arrived' : (body.status === 'pending' || body.status === 'delayed') ? 'Other' : 'Status'
              });
            }
            if (body.shipDate && body.shipDate !== existing.shipDate) {
              updates.ship_date = body.shipDate;
              logs.push({ text: `Ship date updated to ${body.shipDate}.`, tag: 'Date' });
            }
            if ('targetDate' in body) {
              const nextDate = body.targetDate ? String(body.targetDate).trim() : '';
              const prevDate = existing.targetDate || '';
              if (nextDate !== prevDate) {
                updates.target_date = nextDate || null;
                logs.push({
                  text: nextDate ? `Target date updated to ${nextDate}.` : 'Due date set to No due date.',
                  tag: 'Date'
                });
              }
            }
            if (typeof body.pinnedNote === 'string') {
              updates.pinned_note = body.pinnedNote;
            }

            markLocal(productId);
            const { error } = await sb.from('products').update(updates).eq('id', productId);
            if (error) return mockResponse(500, { error: error.message });
            if (logs.length) {
              const logRows = logs.map((l) => {
                const nid = uid('nt');
                markLocal(nid);
                return { id: nid, product_id: productId, type: 'system', author: actor.name, author_color: actor.color, store: actor.store, text: l.text, tag: l.tag, created_at: now };
              });
              await sb.from('notes').insert(logRows);
            }
            const product = await fetchOneProduct(productId);
            version += 1;
            emit('product_updated', { version, product, actor: actor.name, actorColor: actor.color, clientId: body.clientId });
            return mockResponse(200, { version, product });
          }

          if (method === 'DELETE' && sub === '') {
            markLocal(productId);
            await sb.from('products').delete().eq('id', productId);
            latestCache.products = latestCache.products.filter((p) => p.id !== productId);
            version += 1;
            emit('product_deleted', { version, id: productId, name: existing.name, clientId: u.searchParams.get('clientId') });
            return mockResponse(200, { ok: true, version });
          }
        }

        const sm = path.match(/^\/api\/stores\/([^/]+)$/);
        if (method === 'PATCH' && sm) {
          const sid = sm[1];
          const existingStore = latestCache.stores.find((x) => x.id === sid);
          const updates = { updated_at: now };
          if (typeof body.code === 'string' && body.code.trim()) {
            updates.code = body.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) || sid;
          }
          if (typeof body.name === 'string' && body.name.trim()) {
            updates.name = body.name.trim().slice(0, 48);
          }
          if (typeof body.shortName === 'string' && body.shortName.trim()) {
            updates.short_name = body.shortName.trim().slice(0, 20);
          } else if (typeof body.name === 'string' && body.name.trim() && !existingStore?.shortName) {
            updates.short_name = body.name.trim().split(' ')[0].slice(0, 20);
          }
          if (typeof body.district === 'string') updates.district = body.district.trim().slice(0, 60);
          if (typeof body.manager === 'string') updates.manager = body.manager.trim().slice(0, 48);
          if (typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())) {
            updates.color = body.color.trim();
          }
          if (typeof body.capacity === 'number' && Number.isFinite(body.capacity)) {
            updates.capacity = Math.max(5, Math.min(500, Math.round(body.capacity)));
          }
          const { error } = await sb.from('stores').update(updates).eq('id', sid);
          if (error) return mockResponse(500, { error: error.message });
          const { data } = await sb.from('stores').select('*').order('sort_order', { ascending: true });
          if (data) latestCache.stores = data.map(mapStore);
          version += 1;
          emit('stores_updated', { version, stores: latestCache.stores, clientId: body.clientId });
          return mockResponse(200, { version, stores: latestCache.stores });
        }

        return mockResponse(404, { error: 'Unknown endpoint' });
      } catch (err) {
        return mockResponse(500, { error: err.message || 'Database request failed' });
      }
    };
    return;
  }

  // =====================================================================
  // MODE B: LOCAL DEMO FALLBACK (localStorage + BroadcastChannel)
  // =====================================================================
  window.__relayMode = 'local';
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
  const activeES = [];
  const presenceMap = new Map();

  function loadLocalDB() {
    try {
      const raw = localStorage.getItem(LS_DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.stores) && Array.isArray(parsed.products)) return parsed;
      }
    } catch {}
    return buildSeedDB();
  }
  let db = loadLocalDB();
  latestCache = db;
  const saveLocalDB = () => {
    db.updatedAt = new Date().toISOString();
    latestCache = db;
    try { localStorage.setItem(LS_DB_KEY, JSON.stringify(db)); } catch {}
  };
  const emitLocal = (eventName, payload) => activeES.forEach((es) => es._dispatch(eventName, payload));
  const broadcastAll = (eventName, payload) => {
    emitLocal(eventName, payload);
    if (bc) { try { bc.postMessage({ type: 'event', eventName, payload }); } catch {} }
  };

  if (bc) {
    bc.addEventListener('message', (e) => {
      const msg = e.data || {};
      if (msg.type === 'event') {
        db = loadLocalDB();
        latestCache = db;
        emitLocal(msg.eventName, msg.payload);
      } else if (msg.type === 'presence_ping') {
        presenceMap.set(msg.user.clientId, { ...msg.user, lastSeen: Date.now() });
        emitLocal('presence', { users: getPresence() });
      } else if (msg.type === 'presence_bye') {
        presenceMap.delete(msg.clientId);
        emitLocal('presence', { users: getPresence() });
      }
    });
  }

  function getPresence() {
    const now = Date.now();
    for (const [k, v] of presenceMap.entries()) {
      if (now - v.lastSeen > 45000) presenceMap.delete(k);
    }
    return Array.from(presenceMap.values());
  }

  class LocalEventSource {
    constructor(url) {
      this.listeners = {};
      activeES.push(this);
      const u = new URL(url, 'http://local.invalid');
      const clientId = u.searchParams.get('clientId') || uid('cli');
      const user = {
        clientId,
        userId: u.searchParams.get('userId') || clientId,
        name: u.searchParams.get('name') || 'Team Member',
        role: u.searchParams.get('role') || 'Store Lead',
        store: u.searchParams.get('store') || 'DTN',
        color: u.searchParams.get('color') || '#1B4D7A',
        viewingProductId: null,
        lastSeen: Date.now()
      };
      presenceMap.set(clientId, user);
      if (bc) { try { bc.postMessage({ type: 'presence_ping', user }); } catch {} }
      window.addEventListener('beforeunload', () => {
        if (bc) { try { bc.postMessage({ type: 'presence_bye', clientId }); } catch {} }
      });
      setTimeout(() => {
        this._dispatch('open', {});
        this._dispatch('init', { clientId, version: db.version, stores: db.stores, products: db.products, presence: getPresence() });
      }, 25);
    }
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
    _dispatch(name, payload) {
      const ev = { data: JSON.stringify(clone(payload)) };
      (this.listeners[name] || []).forEach((fn) => fn(ev));
    }
    close() {
      const i = activeES.indexOf(this);
      if (i !== -1) activeES.splice(i, 1);
    }
  }
  window.EventSource = LocalEventSource;

  window.__relayResetDemo = () => {
    db = buildSeedDB();
    saveLocalDB();
    broadcastAll('init', { version: db.version, stores: db.stores, products: db.products, presence: getPresence() });
  };

  const getStoreName = (id) => (db.stores.find((s) => s.id === id) || {}).name || id;
  const isValidStore = (id) => db.stores.some((s) => s.id === id);

  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = (input, init = {}) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (!urlStr.startsWith('/api/')) return origFetch ? origFetch(input, init) : Promise.reject(new Error('Offline'));
    const u = new URL(urlStr, 'http://local.invalid');
    const path = u.pathname;
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : {};
    const now = new Date().toISOString();

    if (method === 'GET' && path === '/api/state') return mockResponse(200, { version: db.version, stores: db.stores, products: db.products, presence: getPresence() });
    if (method === 'POST' && path === '/api/presence') {
      const prev = presenceMap.get(body.clientId) || { clientId: body.clientId };
      const updated = { ...prev, ...body, lastSeen: Date.now() };
      presenceMap.set(body.clientId, updated);
      if (bc) { try { bc.postMessage({ type: 'presence_ping', user: updated }); } catch {} }
      emitLocal('presence', { users: getPresence() });
      return mockResponse(200, { ok: true, presence: getPresence() });
    }
    if (method === 'POST' && path === '/api/products') {
      const name = String(body.name || '').trim();
      if (!name) return mockResponse(400, { error: 'Product name is required.' });
      const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
      const orig = isValidStore(body.originalLocation) ? body.originalLocation : db.stores[0].id;
      const targ = isValidStore(body.targetLocation) ? body.targetLocation : db.stores[1].id;
      const curr = isValidStore(body.currentLocation) ? body.currentLocation : orig;
      const qty = Math.max(1, Math.round(Number(body.quantity) || 1));
      const unit = String(body.unit || '').trim();
      const product = {
        id: uid('prd'),
        sku: String(body.sku || '').trim().toUpperCase(),
        name, category: String(body.category || '').trim(), quantity: qty, unit,
        originalLocation: orig, currentLocation: curr, targetLocation: targ,
        status: body.status || 'in_transit', priority: body.priority || 'normal',
        shipDate: body.shipDate || '', targetDate: body.targetDate || '',
        pinnedNote: String(body.pinnedNote || '').trim(),
        createdAt: now, updatedAt: now, updatedBy: actor.name,
        notes: [{ id: uid('nt'), type: 'system', author: actor.name, authorColor: actor.color, store: orig, text: `Created transfer from ${getStoreName(orig)} to ${getStoreName(targ)} (qty ${qty}).`, tag: 'Created', createdAt: now }]
      };
      if (product.pinnedNote) product.notes.push({ id: uid('nt'), type: 'note', author: actor.name, authorColor: actor.color, store: actor.store, text: product.pinnedNote, tag: 'Note', createdAt: now });
      db.products.unshift(product);
      db.version += 1;
      saveLocalDB();
      broadcastAll('product_created', { version: db.version, product, actor: actor.name, actorColor: actor.color, clientId: body.clientId, summary: `${actor.name} logged ${product.name}` });
      return mockResponse(201, { version: db.version, product });
    }
    const m = path.match(/^\/api\/products\/([^/]+)(\/.*)?$/);
    if (m) {
      const p = db.products.find((x) => x.id === m[1]);
      const sub = m[2] || '';
      if (!p) return mockResponse(404, { error: 'Product not found.' });
      if (method === 'POST' && sub === '/notes') {
        const text = String(body.text || '').trim();
        if (!text) return mockResponse(400, { error: 'Note text is required.' });
        const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
        const note = { id: uid('nt'), type: 'note', author: actor.name, authorColor: actor.color, store: body.store || actor.store, text, tag: body.tag || 'Note', createdAt: now };
        p.notes.push(note); p.updatedAt = now; p.updatedBy = actor.name; db.version += 1; saveLocalDB();
        broadcastAll('product_updated', { version: db.version, product: p, actor: actor.name, actorColor: actor.color, clientId: body.clientId, summary: `${actor.name} added a note on ${p.name}` });
        return mockResponse(201, { version: db.version, note, product: p });
      }
      const nm = sub.match(/^\/notes\/([^/]+)$/);
      if (method === 'DELETE' && nm) {
        const i = p.notes.findIndex((n) => n.id === nm[1]);
        if (i !== -1) p.notes.splice(i, 1);
        p.updatedAt = now; db.version += 1; saveLocalDB();
        broadcastAll('product_updated', { version: db.version, product: p, clientId: u.searchParams.get('clientId') });
        return mockResponse(200, { version: db.version, product: p });
      }
      if (method === 'PATCH' && sub === '') {
        const actor = body.actor || { name: "Mead's Team", color: '#1B4D7A', store: '' };
        const logs = [];
        let summary = `${actor.name} updated ${p.name}`;
        if (body.quantity !== undefined) p.quantity = Math.max(1, Math.round(Number(body.quantity) || 1));
        if (typeof body.sku === 'string') p.sku = body.sku.trim().toUpperCase().slice(0, 64);
        if (typeof body.name === 'string' && body.name.trim()) {
          const nextName = body.name.trim().slice(0, 140);
          if (nextName !== p.name) {
            logs.push({ text: `Product renamed: ${p.name} → ${nextName}.`, tag: 'Name' });
            p.name = nextName;
          }
        }
        if (typeof body.unit === 'string') p.unit = body.unit.trim();
        if (body.priority) p.priority = body.priority;
        if (body.originalLocation && isValidStore(body.originalLocation) && body.originalLocation !== p.originalLocation) {
          logs.push({ text: `Original location updated: ${getStoreName(p.originalLocation)} → ${getStoreName(body.originalLocation)}.`, tag: 'Location' });
          p.originalLocation = body.originalLocation;
        }
        if (body.targetLocation && isValidStore(body.targetLocation) && body.targetLocation !== p.targetLocation) {
          logs.push({ text: `Target location updated: ${getStoreName(p.targetLocation)} → ${getStoreName(body.targetLocation)}.`, tag: 'Location' });
          p.targetLocation = body.targetLocation;
        }
        if (body.currentLocation && isValidStore(body.currentLocation) && body.currentLocation !== p.currentLocation) {
          const prev = p.currentLocation; p.currentLocation = body.currentLocation;
          const arrived = p.currentLocation === p.targetLocation;
          logs.push({ text: arrived ? `Arrived at target location ${getStoreName(p.currentLocation)} (from ${getStoreName(prev)}).` : `Moved current location: ${getStoreName(prev)} → ${getStoreName(p.currentLocation)}.`, tag: arrived ? 'Delivered' : 'Location' });
          summary = `${actor.name} moved ${p.name} to ${getStoreName(p.currentLocation)}`;
          if (arrived && !body.status) p.status = 'delivered';
          else if (!arrived && p.status === 'delivered' && !body.status) p.status = 'in_transit';
        }
        if (body.status && body.status !== p.status) {
          logs.push({ text: `Status changed: ${statusLabel(p.status)} → ${statusLabel(body.status)}.`, tag: body.status === 'delivered' ? 'Arrived' : (body.status === 'pending' || body.status === 'delayed') ? 'Other' : 'Status' });
          p.status = body.status;
        }
        if (body.shipDate && body.shipDate !== p.shipDate) { p.shipDate = body.shipDate; logs.push({ text: `Ship date updated to ${body.shipDate}.`, tag: 'Date' }); }
        if ('targetDate' in body) {
          const nextDate = body.targetDate ? String(body.targetDate).trim() : '';
          const prevDate = p.targetDate || '';
          if (nextDate !== prevDate) {
            p.targetDate = nextDate;
            logs.push({ text: nextDate ? `Target date updated to ${nextDate}.` : 'Due date set to No due date.', tag: 'Date' });
          }
        }
        if (typeof body.pinnedNote === 'string') p.pinnedNote = body.pinnedNote;
        logs.forEach((l) => p.notes.push({ id: uid('nt'), type: 'system', author: actor.name, authorColor: actor.color, store: actor.store, text: l.text, tag: l.tag, createdAt: now }));
        p.updatedAt = now; p.updatedBy = actor.name; db.version += 1; saveLocalDB();
        broadcastAll('product_updated', { version: db.version, product: p, actor: actor.name, actorColor: actor.color, clientId: body.clientId, summary });
        return mockResponse(200, { version: db.version, product: p });
      }
      if (method === 'DELETE' && sub === '') {
        const i = db.products.findIndex((x) => x.id === p.id);
        db.products.splice(i, 1); db.version += 1; saveLocalDB();
        broadcastAll('product_deleted', { version: db.version, id: p.id, name: p.name, clientId: u.searchParams.get('clientId') });
        return mockResponse(200, { ok: true, version: db.version });
      }
    }
    const sm = path.match(/^\/api\/stores\/([^/]+)$/);
    if (method === 'PATCH' && sm) {
      const s = db.stores.find((x) => x.id === sm[1]);
      if (!s) return mockResponse(404, { error: 'Store not found.' });
      if (typeof body.code === 'string' && body.code.trim()) {
        s.code = body.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) || s.code;
      }
      if (typeof body.name === 'string' && body.name.trim()) s.name = body.name.trim().slice(0, 48);
      if (typeof body.shortName === 'string' && body.shortName.trim()) {
        s.shortName = body.shortName.trim().slice(0, 20);
      } else if (typeof body.name === 'string' && body.name.trim() && !s.shortName) {
        s.shortName = body.name.trim().split(' ')[0].slice(0, 20);
      }
      if (typeof body.district === 'string') s.district = body.district.trim().slice(0, 60);
      if (typeof body.manager === 'string') s.manager = body.manager.trim().slice(0, 48);
      if (typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())) s.color = body.color.trim();
      if (typeof body.capacity === 'number' && Number.isFinite(body.capacity)) s.capacity = Math.max(5, Math.min(500, Math.round(body.capacity)));
      db.version += 1; saveLocalDB();
      broadcastAll('stores_updated', { version: db.version, stores: db.stores, clientId: body.clientId });
      return mockResponse(200, { version: db.version, store: s, stores: db.stores });
    }
    return mockResponse(404, { error: 'Unknown endpoint' });
  };
})();
